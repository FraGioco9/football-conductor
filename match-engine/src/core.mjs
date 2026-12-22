import {createNativeCarryContactObserver} from './native-carry-contact-events.mjs';
import {createCanonicalActionRecorder} from './canonical-action-recorder.mjs';
import {observeNativeShotBlock} from './defensive-intervention-selection.mjs';
import {attackDirection,nativeHalfFormationReady,nativeOpeningFormationReady} from './match-directions.mjs';
import {createNativeRestartMask,nativeRestartAllowed,planNativeGroundRestartImpulse,nativeGroundRestartContactReady} from './native-restart-policy.mjs';
// ME-01: isolated, deterministic 3D physics core. No browser, HTTP, D1 or football-world dependencies.
import {speedDependentDragCd} from './aerodynamics.mjs';
import {magnusLift,MAGNUS_SPIN_LIMIT_RAD_S} from './magnus.mjs';
import {literatureCandidateForces} from './literature-aero-candidate.mjs';
import {createPrivateRapierFootContactBridge,hasExclusiveNativeShoeStart,usesNativePairedShoeBridge}
 from './rapier-foot-contact-bridge.mjs';
import {createPrivateRapier22BodyBridge} from './rapier-22-body-bridge.mjs';
import {createPrivatePhysicalActionExecutor}
 from './private-physical-action-executor.mjs';
import {CANONICAL_BEHAVIOR_PROFILE,nativeKeeperSequenceInterrupted,nativeDefensiveInterventionAllowed,nativeKeeperCloseChallengeAllowed} from './native-fundamental-mask.mjs';
import {INITIAL_PLAYERS} from './player-movement.mjs';
import {createBasicMatchRefereeB05,nativeRefereeKeeperEvidence} from './basic-match-referee-b05.mjs';
import {requireDiagnosticEndReceipt} from './period-clock-a3.mjs';
import {resolveLabFixture,resolveLabShotStart,bindLabFixtureRequest,labFixtureExclusiveSourceAllowed,resolveLabResearchAdmissionScope,resolveLabAdmissionScope,resolveLabPhysicalActionPolicy,resolveLabExecutorContext,resolveLabKeeperConstructionContext,resolveLabObserverConstructionContext,resolveLabBodyGuardConstructionContext,resolveLabShoeConstructionContext,resolveLabRuntimeContext,resolveLabInitialContext,resolveLabCarryMaterialRequest,labTackleProfileInvalid,resolveLabGroundDeliveryAdmission,resolveLabIsolatedExerciseAdmission,resolveLabBodyAdmission,resolveLabCollectiveAdmission,resolveLabPeriodAdmission,resolveLabShotAdmission,resolveLabCarryStagingAdmission,resolveLabSprintResearchAdmission,resolveLabSoloCarryResearchAdmission,resolveLabSoloScaleAdmission,labLatestDynamicsInvalid,labFullFieldCollectiveInvalid,resolveLabGroundSurfaceMode,resolveLabKeeperReceiptMode,resolveLabBlockWitnessMode,resolveLabExecutorDeliveryContext,resolveLabRuntimeDeliveryEvidenceContext,resolveLabKeeperSingleShotPhase,labB06bOriginalActionSuppressed,labCurledShotFlightEnabled,labB06bNativeShotAdmissionInvalid,labB06bOpeningAdmissionInvalid,labB06bGoalRestartAdmissionInvalid,labB06bHalftimeAdmissionInvalid,labB05bRestartSourceAdmissionInvalid,labB05RestartAdmissionInvalid,labPhysicalActionAdmissionInvalid,labM8BodyEncounterAdmissionInvalid,labM13UnstagedBodyFeedbackAdmissionInvalid,labResearchShotAdmissionInvalid,labResearchShotBlockedLaneAdmissionInvalid,labResearchShotWideCrossAdmissionInvalid,labResearchDefensiveAdmissionInvalid,labResearchDefensiveKindAdmissionInvalid,labResearchGoalkeeperSaveAdmissionInvalid,labResearchControlSideAdmissionInvalid,labResearchControlOpponentAdmissionInvalid} from './small-sided-lab-scenarios.mjs';
import {createNativeBallControlObserver,createDribbleTransitionObserver,observeNativeShoulderChallenge,observeDribbleShield} from './isolated-dribble-touches.mjs';
import {createSmallSidedNativeBodyGuard,createNativeKeeperDive,createNativeThrowInHands}
 from './small-sided-native-body-guard.mjs';
import {nativeKeeperCompetingContact} from './small-sided-native-body-guard.mjs';
import {initialResearchBodyEncounterLineup}
 from './research-body-encounter-initial-lineup.mjs';
import {initialResearchShotLineup} from './research-shot-initial-lineup.mjs';
import {basicSourcePositiveRestartSetup}
 from './basic-restart-source-lineup-b05b.mjs';
import {initialB06bOpeningLineup} from './basic-opening-kickoff-lineup-b06b.mjs';
import {initialResearchDefensiveLineup}
 from './basic-defensive-physical-actions-b03.mjs';
import {initialResearchGoalkeeperSaveLineup}
 from './goalkeeper-save-foundation-b02.mjs';
import {initialResearchControlLineup} from './research-control-initial-lineup.mjs';
import {initialResearchCarryLineup} from './research-carry-initial-lineup.mjs';
export const ENGINE_VERSION = 'me-01-physics-v4';
// Internal canonical modern physics identity. The validated scenario boundary
// supplies the same object for every modern exercise; no selectable coefficients.
export const CANONICAL_PHYSICS_PROFILE=Object.freeze({version:'canonical-native-physics-v1'});
export const PHYSICS_VERSION = '@dimforge/rapier3d-deterministic-compat@0.21.0';
export const FIXED_DT = 1 / 60;
export const BALL_RADIUS = 0.11;
// ME-PHYS-02: explicit match-ball mass and thin-shell rotational inertia proxy.
export const BALL_MASS_KG = 0.43;
export const BALL_INERTIA_KG_M2 = (2 / 3) * BALL_MASS_KG * BALL_RADIUS ** 2;
// ME-PHYS-07 candidate aerodynamic drag; diagnostic-only until owner approval.
export const AIR_DENSITY_KG_M3 = 1.225;
export const BALL_FRONTAL_AREA_M2 = Math.PI * BALL_RADIUS ** 2;
export const DRAG_EXPERIMENT_CD = 0.24; // illustrative constant coefficient, not a universal soccer-ball Cd.
export const GROUND_RESTITUTION = 0.62; // candidate: measure LAB-05 rebound against FIFA turf reference.
export const BALL_RESTITUTION = 0.62;
// Only explicitly archived ground-carry research may retain zero bounce.
export function nativeBallGroundContactProfile(historicalCarryPhysics=false){
 if(typeof historicalCarryPhysics!=='boolean')throw new TypeError('Boolean historical carry material mode required');
 return Object.freeze({groundRestitution:historicalCarryPhysics?0:GROUND_RESTITUTION,ballRestitution:historicalCarryPhysics?0:BALL_RESTITUTION,groundFriction:0.65,ballFriction:0.45});
}
// Native ground support geometry, not painted field or goal-line authority.
// Keep both accepted extents; only the compatibility adapter selects the mode.
export function nativeBallGroundSurfaceHalfExtents(mode){
 if(mode==='extended')return Object.freeze([53.5,35,0.2]);
 if(mode==='legacy')return Object.freeze([52.5,34,0.2]);
 throw new TypeError('Unknown native ground surface mode');
}
// Read-only deliberate block provenance; no contact or action authority.
export function nativeDeliberateBlockWitness(decision,mode,playerFrame,actor){
 return decision&&(mode==='collective'||playerFrame?.defensiveDecision?.kind==='block'&&playerFrame.blockApproach?.actorId===actor);
}
// Public scenario Z is clearance from grass to the ball's underside; Rapier Z is center height.
export const toCenterHeight = clearance => clearance + BALL_RADIUS;
export const toGroundClearance = centerHeight => Math.max(0, centerHeight - BALL_RADIUS);
// ME-GRASS-01: provisional rolling resistance for level grass, not collider sliding friction.
// 0.8 m/s² is inside reported football turf roll-deceleration ranges (0.45–1.5).
export const GRASS_ROLL_DECELERATION = 0.8;
export const ROLL_STOP_SPEED = 0.04;
export const GRAVITY = Object.freeze({x: 0, y: 0, z: -9.81});
export const PRESETS = Object.freeze({
  drop: Object.freeze({x: 0, y: 0, z: 3, vx: 0, vy: 0, vz: 0}),
  launch: Object.freeze({x: -18, y: -3, z: 0.8, vx: 11, vy: 2, vz: 10}),
  roll: Object.freeze({x: 0, y: 0, z: 0, vx: 4, vy: 0, vz: 0}),
  bounce: Object.freeze({x: 0, y: 0, z: 2, vx: 0, vy: 0, vz: 0})
});
const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
const BOUNDS = Object.freeze({x: 48, y: 30, z: 30, vx: 60, vy: 60, vz: 60});

export function normalizeScenario(input = {}) {
  return normalizeScenarioWithinBounds(input,BOUNDS);
}
// Private bound override, reachable only after canonical Tap-in setup verification.
function normalizeScenarioWithinBounds(input,bounds) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invalid scenario');
  if (Object.keys(input).some(key => !['preset', 'seed', ...FIELDS].includes(key)))
    throw new TypeError('Unknown scenario field');
  const preset = input.preset ?? 'drop';
  if (!Object.hasOwn(PRESETS, preset)) throw new TypeError('Unknown preset');
  const seed = input.seed ?? 'me01-fixed';
  if (typeof seed !== 'string' || !/^[a-zA-Z0-9._:-]{1,64}$/.test(seed))
    throw new TypeError('Invalid seed');
  const data = {preset, seed};
  for (const key of FIELDS) {
    const value = input[key] ?? PRESETS[preset][key];
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > bounds[key])
      throw new RangeError('Invalid value for ' + key);
    data[key] = Object.is(value, -0) ? 0 : value;
  }
  if (data.z < 0) throw new RangeError('Ball clearance cannot be below the surface');
  return Object.freeze(data);
}

export function canonicalSnapshot(state) {
  const p = state.ball.position, v = state.ball.velocity;
  const n = value => {
    if (!Number.isFinite(value)) throw new RangeError('Non-finite physics state');
    return Math.round(value * 1e7) / 1e7;
  };
  return JSON.stringify([ENGINE_VERSION, state.tick, n(p.x), n(p.y), n(p.z),
    n(v.x), n(v.y), n(v.z)]);
}

// The existing bounded Magnus law is evaluated from the actual physical state,
// not from the source action, fixture label, shot profile or player count.
export function canonicalNativeBallLift(position,velocity,angularVelocity){
 if(!position||!Number.isFinite(position.z))throw new TypeError('Finite native ball height required');
 if(position.z<=BALL_RADIUS+0.02)return Object.freeze({x:0,y:0,z:0});
 return magnusLift(velocity,angularVelocity,{
  radiusM:BALL_RADIUS,densityKgM3:AIR_DENSITY_KG_M3,areaM2:BALL_FRONTAL_AREA_M2
 }).force;
}

export function createEngine(RAPIER, input = {}, {
  canonicalPhysicalProfile = null,
  canonicalBehaviorProfile = null,
  diagnosticInitialRollFraction = 0,
  diagnosticGrassRollDecelerationMps2 = GRASS_ROLL_DECELERATION,
  diagnosticAirDragCd = 0,
  diagnosticAirDragModel = 'none',
  diagnosticAerodynamicProfile = 'none',
  diagnosticMagnusSpinRadS = null,
  diagnosticMagnusLiftEnabled = true,
  diagnosticSpinDecayRatePerS = 0,
  diagnosticPlayerFootContactsEnabled = false,
  diagnosticPlayerBodyCollidersEnabled = false,
  diagnosticSharedContactEventsEnabled = false,
  diagnosticResearchBodyEncounter = false,
  diagnosticUnstagedBodyFeedbackEnabled = false,
  diagnosticAutonomousFixtureActionEnabled = false,
  diagnosticLatestLabDynamics = false,
  diagnosticGroundLeadEnabled = false,
  diagnosticGroundControlMode = 'legacy',
  diagnosticMovingGroundReceiver = false,
  diagnosticIsolatedShotProfile = 'power',
  diagnosticFirstTimeShot = false,
  diagnosticAutonomousCarryEnabled = false,
  diagnosticResearchShotAttacker = null,
  diagnosticResearchShotBlockedLane = false,
  diagnosticResearchShotWideCross = false,
  diagnosticResearchGoalkeeperSaveSide = null,
  diagnosticResearchDefensiveSide = null,
  diagnosticResearchDefensiveKind = null,
  diagnosticBasicRestartEnabled = false,
  diagnosticBasicRestartSource = null,
  diagnosticBasicRestartAttackSide = null,
  diagnosticB06bHalftimeTick = null,
  diagnosticB06bOpeningKickoffEnabled = false,
  diagnosticB06bGoalRestartEnabled = false,
  diagnosticB06bNativeShotSide = null,
  diagnosticSmallSidedSituation = null,
  diagnosticSmallSidedSide = null,
  diagnosticSmallSidedVariantIndex = 0,
  diagnosticCarryRunwayStart = false,
  diagnosticBodyRelativeCarryStance = false,
  diagnosticSoloShoeWidthScale = 1,
  diagnosticSoloShoeLengthScale = 1,
  diagnosticSoloRecoveryStepScale = 1,
  diagnosticSoloSprintCadenceScale = 1,
  diagnosticSoloSprintLateralTrackScale = 1,
  diagnosticSoloSprintActiveFootReleaseM = 0,
  diagnosticIntentDrivenSoloCarryEnabled = false,
  diagnosticHistoricalCarryPhysics = false,
  diagnosticNativeFixedCarryResearchEnabled = false,
  diagnosticNativeFixedSprintLongStrideEnabled = false,
  diagnosticSmallSidedBodyGuardEnabled = false,
  diagnosticCollectiveActions = false,
  diagnosticNativeHalfTicks = null,
  diagnosticNativeOpeningRequired = false,
  diagnosticPeriodAuthority = null,
  diagnosticNativeAerialEnabled = false,
  diagnosticKeeperSingleShot = false,
  diagnosticDirectedDribble = false,
  diagnosticDuelTackleProfile = 'mixed',
   diagnosticSmallSidedBodyFeedbackEnabled = false,
  diagnosticResearchControlReceiver = false,
  diagnosticResearchControlSide = 'home',
  diagnosticResearchControlOpponentFirst = false,
  diagnosticResearchReceivingCushionEnabled = false,
  diagnosticResearchReceivingDecisionEnabled = false,
   diagnosticResearchReceiverTapEnabled = false,
  diagnosticResearchControlCloseDefender = false,
  diagnosticResearchControlSpaceDefender = false,
   diagnosticResearchControlContestDefender = false,
  diagnosticResearchCarrySide = null
} = {}) {
  if (!RAPIER || typeof RAPIER.World !== 'function') throw new TypeError('Rapier 3D required');
  if(canonicalPhysicalProfile!==null&&canonicalPhysicalProfile!==CANONICAL_PHYSICS_PROFILE)
   throw new TypeError('Original canonical physical profile required');
  const canonicalPhysics=canonicalPhysicalProfile===CANONICAL_PHYSICS_PROFILE;
  if(canonicalBehaviorProfile!==null&&(canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||
     !canonicalPhysics||diagnosticSmallSidedSituation===null||!diagnosticPlayerFootContactsEnabled||
     !diagnosticAutonomousFixtureActionEnabled||!diagnosticLatestLabDynamics||
     diagnosticGroundControlMode!=='legacy'||diagnosticResearchReceivingCushionEnabled||
     diagnosticResearchReceivingDecisionEnabled||diagnosticResearchReceiverTapEnabled))
   throw new TypeError('Original canonical behavior requires current physical participants without historical overrides');
  // Historical counterfactuals remain accessible through their original
  // explicit research adapters, never through the canonical modern profile.
  if(canonicalPhysics&&(diagnosticHistoricalCarryPhysics||diagnosticIntentDrivenSoloCarryEnabled||
     diagnosticNativeFixedCarryResearchEnabled||diagnosticNativeFixedSprintLongStrideEnabled||
     diagnosticGrassRollDecelerationMps2!==GRASS_ROLL_DECELERATION||
     diagnosticAirDragCd!==0||diagnosticAirDragModel!=='none'||diagnosticAerodynamicProfile!=='none'||
     diagnosticMagnusSpinRadS!==null||diagnosticMagnusLiftEnabled!==true||diagnosticSpinDecayRatePerS!==0||
     diagnosticPlayerBodyCollidersEnabled||diagnosticSharedContactEventsEnabled||
     diagnosticResearchBodyEncounter||diagnosticUnstagedBodyFeedbackEnabled||
     diagnosticSoloShoeWidthScale!==1||diagnosticSoloShoeLengthScale!==1||diagnosticSoloRecoveryStepScale!==1||
     diagnosticSoloSprintCadenceScale!==1||diagnosticSoloSprintLateralTrackScale!==1||
     diagnosticSoloSprintActiveFootReleaseM!==0||
     diagnosticSmallSidedSituation===null&&(diagnosticAutonomousFixtureActionEnabled||
      diagnosticPlayerFootContactsEnabled||diagnosticSmallSidedBodyGuardEnabled||
      diagnosticSmallSidedBodyFeedbackEnabled||diagnosticAutonomousCarryEnabled||
      diagnosticBasicRestartEnabled)))
   throw new TypeError('Canonical physics rejects historical or counterfactual physical overrides');
  const labResearchAdmissionScope=resolveLabResearchAdmissionScope(diagnosticSmallSidedSituation);
  const labShotAdmission=resolveLabShotAdmission({isolatedShot:labResearchAdmissionScope.isolatedShot},{
     firstTime:diagnosticFirstTimeShot,latest:diagnosticLatestLabDynamics,
     profile:diagnosticIsolatedShotProfile,rollFraction:diagnosticInitialRollFraction});
  if(labShotAdmission.invalidFirstTime)
    throw new TypeError('First-time shot requires canonical rolling-ball isolated shooter');
  if(labShotAdmission.invalidProfile)
    throw new TypeError('Shot profile is available only in current isolated shot LAB');
  if(labLatestDynamicsInvalid({latest:diagnosticLatestLabDynamics,actions:diagnosticAutonomousFixtureActionEnabled}))
    throw new TypeError('Current LAB dynamics require original native action authority');
  const labGroundDeliveryAdmission=resolveLabGroundDeliveryAdmission({
     ordinary:labResearchAdmissionScope.ordinary,passPair:labResearchAdmissionScope.passPair},{
     latest:diagnosticLatestLabDynamics,feet:diagnosticPlayerFootContactsEnabled,collective:diagnosticCollectiveActions,
     lead:diagnosticGroundLeadEnabled,control:diagnosticGroundControlMode,moving:diagnosticMovingGroundReceiver,
     tackle:diagnosticDuelTackleProfile});
  if(labGroundDeliveryAdmission.invalidLead)
    throw new TypeError('Ground lead requires current native pass or collective session');
  if(labGroundDeliveryAdmission.invalidControl)
    throw new TypeError('Graded ground control requires current native ground lead');
  if(labGroundDeliveryAdmission.invalidMoving)
    throw new TypeError('Moving ground receiver requires original native pass pair');
  if(typeof diagnosticPlayerFootContactsEnabled!=='boolean')
    throw new TypeError('Boolean opt-in required for private shoe physics');
  // M9: the only permitted dual-source mode is explicitly research-only,
  // action-disabled, and drains exactly ONE current-world native event queue.
  // Existing isolated shoe/body paths are unchanged and remain default OFF.
  if(typeof diagnosticPlayerBodyCollidersEnabled!=='boolean'||
     typeof diagnosticSharedContactEventsEnabled!=='boolean'||
     (diagnosticPlayerBodyCollidersEnabled&&
      diagnosticPlayerFootContactsEnabled&&!diagnosticSharedContactEventsEnabled)||
     (diagnosticSharedContactEventsEnabled&&
      (!diagnosticPlayerBodyCollidersEnabled||
       !diagnosticPlayerFootContactsEnabled||
       diagnosticAutonomousFixtureActionEnabled||
       diagnosticAutonomousCarryEnabled)))
    throw new TypeError('Shared contact events require both native bridges without football action authority');
  const labCarryStagingAdmission=resolveLabCarryStagingAdmission({
     ordinary:labResearchAdmissionScope.ordinary,soloCarry:labResearchAdmissionScope.soloCarry,
     dribbleDuel:labResearchAdmissionScope.dribbleDuel},{
     side:diagnosticSmallSidedSide,runway:diagnosticCarryRunwayStart,stance:diagnosticBodyRelativeCarryStance,
     variant:diagnosticSmallSidedVariantIndex,collective:diagnosticCollectiveActions,
     guard:diagnosticSmallSidedBodyGuardEnabled,directed:diagnosticDirectedDribble,
     feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,
     historical:diagnosticHistoricalCarryPhysics,intent:diagnosticIntentDrivenSoloCarryEnabled,
     fixed:diagnosticNativeFixedCarryResearchEnabled});
  if(labCarryStagingAdmission.invalidPair)
   throw new TypeError('Small-sided situation and attacking side must be paired');
  if(labCarryStagingAdmission.invalidRunway)
   throw new TypeError('Pre-kickoff runway only for solo native/intent research');
  if(labCarryStagingAdmission.invalidStance)
   throw new TypeError('Body-relative stance requires current native Carry movement');
  if(labCarryStagingAdmission.invalidVariant)
   throw new TypeError('Small-sided variant requires a paired physical exercise');
  const labSprintResearchAdmission=resolveLabSprintResearchAdmission({soloCarry:labResearchAdmissionScope.soloCarry},{
     release:diagnosticSoloSprintActiveFootReleaseM,longStride:diagnosticNativeFixedSprintLongStrideEnabled,
     fixed:diagnosticNativeFixedCarryResearchEnabled,cadence:diagnosticSoloSprintCadenceScale,
     lateral:diagnosticSoloSprintLateralTrackScale,guard:diagnosticSmallSidedBodyGuardEnabled});
  if(labSprintResearchAdmission.invalidRelease)
   throw new TypeError('Active-foot release only in isolated genuine Sprint experiment');
  if(labSprintResearchAdmission.invalidLongStride)
   throw new TypeError('Long-stride trial requires isolated fixed native Carry');
  const labSoloCarryResearchAdmission=resolveLabSoloCarryResearchAdmission({soloCarry:labResearchAdmissionScope.soloCarry},{
     fixed:diagnosticNativeFixedCarryResearchEnabled,runway:diagnosticCarryRunwayStart,
     intent:diagnosticIntentDrivenSoloCarryEnabled,feet:diagnosticPlayerFootContactsEnabled,
     actions:diagnosticAutonomousFixtureActionEnabled,guard:diagnosticSmallSidedBodyGuardEnabled,
     width:diagnosticSoloShoeWidthScale,length:diagnosticSoloShoeLengthScale,
     recovery:diagnosticSoloRecoveryStepScale,cadence:diagnosticSoloSprintCadenceScale,lateral:diagnosticSoloSprintLateralTrackScale});
  if(labSoloCarryResearchAdmission.invalidFixed)
   throw new TypeError('Native fixed Carry only in interior isolated DEV research');
  if(labSoloCarryResearchAdmission.invalidIntent)
   throw new TypeError('Intent SOLO gameplay is DEV-only and cannot alter native modes');
  const labSoloScaleAdmission=resolveLabSoloScaleAdmission({soloCarry:labResearchAdmissionScope.soloCarry},{
     width:diagnosticSoloShoeWidthScale,length:diagnosticSoloShoeLengthScale,
     recovery:diagnosticSoloRecoveryStepScale,cadence:diagnosticSoloSprintCadenceScale,
     lateral:diagnosticSoloSprintLateralTrackScale,feet:diagnosticPlayerFootContactsEnabled,
     actions:diagnosticAutonomousFixtureActionEnabled,guard:diagnosticSmallSidedBodyGuardEnabled,
     longStride:diagnosticNativeFixedSprintLongStrideEnabled});
  if(labSoloScaleAdmission.invalidWidth)
   throw new TypeError('Only isolated solo Carry counterfactual shoe widths 0.9/1/1.1');
  if(labSoloScaleAdmission.invalidLongitudinal)
   throw new TypeError('Longitudinal solo shoe experiments require guarded native Carry');
  if(labSoloScaleAdmission.invalidGait)
   throw new TypeError('Sprint gait research requires original guarded solo Carry');
  const labAdmissionScope=resolveLabAdmissionScope(diagnosticSmallSidedSituation);
  const labBodyAdmission=resolveLabBodyAdmission({bodyGuardEligible:labAdmissionScope.bodyGuardEligible},{
     feedback:diagnosticSmallSidedBodyFeedbackEnabled,guard:diagnosticSmallSidedBodyGuardEnabled,
     feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,
     bodyColliders:diagnosticPlayerBodyCollidersEnabled,sharedContact:diagnosticSharedContactEventsEnabled});
  if(labBodyAdmission.invalidFeedback)
    throw new TypeError('Small-sided feedback needs selected physical bodies');
  if(labBodyAdmission.invalidGuard)
   throw new TypeError('LAB body collision requires a small-sided exercise with actual shoe source');
  const commonRestrictedDuel=canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&
   labAdmissionScope.directedDribble&&['standing','sliding','shoulder'].includes(diagnosticDuelTackleProfile);
  if(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&diagnosticDirectedDribble&&!commonRestrictedDuel)
   throw new TypeError('Canonical directed observer requires restricted native duel');
  if(commonRestrictedDuel&&!diagnosticCollectiveActions)
   throw new TypeError('Canonical restricted duel requires the common native policy');
  const labCollectiveAdmission=resolveLabCollectiveAdmission({collectiveEligible:labAdmissionScope.collectiveEligible},{
     collective:diagnosticCollectiveActions,aerial:diagnosticNativeAerialEnabled,
     guard:diagnosticSmallSidedBodyGuardEnabled,feedback:diagnosticSmallSidedBodyFeedbackEnabled,
     keeper:diagnosticKeeperSingleShot,directed:diagnosticDirectedDribble,tackle:diagnosticDuelTackleProfile,
     commonRestrictedDuel});
  if(labCollectiveAdmission.invalidCollective)throw new TypeError('Native open play requires guarded participants without isolated overrides');
  if(labCollectiveAdmission.invalidAerial)
   throw new TypeError('Native aerial research requires guarded collective action source');
  const labPeriodAdmission=resolveLabPeriodAdmission({fullField:labAdmissionScope.fullField},{
     halfTicks:diagnosticNativeHalfTicks,collective:diagnosticCollectiveActions,
     opening:diagnosticNativeOpeningRequired,authority:diagnosticPeriodAuthority});
  if(labPeriodAdmission.invalidHalf)
   throw new TypeError('Native match half requires guarded full-field physical clock');
  if(labPeriodAdmission.invalidOpening)
   throw new TypeError('Native opening requires guarded full-field period clock');
  if(labPeriodAdmission.invalidAuthority)
   throw new TypeError('A3 diagnostic authority requires original native opening');
  const labIsolatedExerciseAdmission=resolveLabIsolatedExerciseAdmission({
     directedDribble:labAdmissionScope.directedDribble,keeperSingleShot:labAdmissionScope.keeperSingleShot},{
     directed:diagnosticDirectedDribble,keeper:diagnosticKeeperSingleShot,bodyGuard:diagnosticSmallSidedBodyGuardEnabled});
  if(labIsolatedExerciseAdmission.invalidDirected)
   throw new TypeError('Directed dribble requires original guarded 1v1');
  if(labTackleProfileInvalid({block:labAdmissionScope.block,interception:labAdmissionScope.interception},{
     profile:diagnosticDuelTackleProfile,bodyGuard:diagnosticSmallSidedBodyGuardEnabled,directedDribble:diagnosticDirectedDribble||commonRestrictedDuel}))
   throw new TypeError('Tackle profile requires original guarded directed duel');
  if(labIsolatedExerciseAdmission.invalidKeeper)
   throw new TypeError('Single-shot exercise requires the native keeper duel');
  if(labFullFieldCollectiveInvalid({fullField:labAdmissionScope.fullField},{collective:diagnosticCollectiveActions}))throw new TypeError('Full field requires guarded native open play');
  // Bind the same raw fixture request for admission, exact shot start and
  // later independent construction. No validation or physical state is cached.
  const labFixtureRequest=bindLabFixtureRequest({variantIndex:diagnosticSmallSidedVariantIndex,
     carryRunwayStart:diagnosticCarryRunwayStart,bodyRelativeCarryStance:diagnosticBodyRelativeCarryStance,
     isolatedShotProfile:diagnosticIsolatedShotProfile,firstTimeShot:diagnosticFirstTimeShot,
     duelTackleProfile:diagnosticDuelTackleProfile,movingGroundReceiver:diagnosticMovingGroundReceiver});
  if(diagnosticSmallSidedSituation!==null){
   resolveLabFixture(diagnosticSmallSidedSituation,
   diagnosticSmallSidedSide,INITIAL_PLAYERS,labFixtureRequest.options);
   if(!labFixtureExclusiveSourceAllowed({
      feet:diagnosticPlayerFootContactsEnabled,
      actions:diagnosticAutonomousFixtureActionEnabled,
      bodyColliders:diagnosticPlayerBodyCollidersEnabled,
      sharedContact:diagnosticSharedContactEventsEnabled,
      halftimeTick:diagnosticB06bHalftimeTick,
      nativeShotSide:diagnosticB06bNativeShotSide,
      openingKickoff:diagnosticB06bOpeningKickoffEnabled,
      goalRestart:diagnosticB06bGoalRestartEnabled,
      basicRestart:diagnosticBasicRestartEnabled,
      basicRestartSource:diagnosticBasicRestartSource,
      researchShotAttacker:diagnosticResearchShotAttacker,
      researchDefensiveSide:diagnosticResearchDefensiveSide,
      researchControlReceiver:diagnosticResearchControlReceiver,
      researchCarrySide:diagnosticResearchCarrySide,
      researchKeeperSide:diagnosticResearchGoalkeeperSaveSide}))
    throw new TypeError('Small-sided exercise exclusively requires original Rapier feet and uniform AI');
  }
  if(labPhysicalActionAdmissionInvalid(diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticPlayerFootContactsEnabled))
    throw new TypeError('Physical actions require explicit genuine shoe-source opt-in');
  if(labB05RestartAdmissionInvalid({enabled:diagnosticBasicRestartEnabled,feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,bodies:diagnosticPlayerBodyCollidersEnabled,shared:diagnosticSharedContactEventsEnabled,shotAttacker:diagnosticResearchShotAttacker,controlReceiver:diagnosticResearchControlReceiver,carrySide:diagnosticResearchCarrySide,defensiveSide:diagnosticResearchDefensiveSide,keeperSide:diagnosticResearchGoalkeeperSaveSide}))
    throw new TypeError('B05 restart may only use isolated source-bound DEV ball/feet without kick authority');
  if(labB05bRestartSourceAdmissionInvalid(diagnosticBasicRestartSource,diagnosticBasicRestartAttackSide,diagnosticBasicRestartEnabled))
   throw new TypeError('B05b authentic source must be tied to bounded DEV restart');
  if(labB06bOpeningAdmissionInvalid(diagnosticB06bOpeningKickoffEnabled,diagnosticB06bHalftimeTick))
    throw new TypeError('B06b opening requires original private regulation opt-in');
  if(labB06bGoalRestartAdmissionInvalid(diagnosticB06bGoalRestartEnabled,diagnosticB06bHalftimeTick,diagnosticB06bOpeningKickoffEnabled))
   throw new TypeError('B06b goal restart needs isolated non-opening regulation source');
  // H2b2b1: only this coupled, private research option may reuse the
  // EXISTING original uniform 22-player shot selector during a mini match.
  // An unrelated SHOT LAB, ordinary engine, or 90-minute audit cannot opt in.
  if(labB06bNativeShotAdmissionInvalid({
      nativeShotSide:diagnosticB06bNativeShotSide,halftimeTick:diagnosticB06bHalftimeTick,
      goalRestart:diagnosticB06bGoalRestartEnabled,openingKickoff:diagnosticB06bOpeningKickoffEnabled,
      actions:diagnosticAutonomousFixtureActionEnabled,carry:diagnosticAutonomousCarryEnabled,
      shotAttacker:diagnosticResearchShotAttacker,blockedLane:diagnosticResearchShotBlockedLane,
      wideCross:diagnosticResearchShotWideCross}))
   throw new TypeError('B06b native shot must use isolated original mini-match Rapier action source');
  if(diagnosticB06bHalftimeTick!==null&&(labB06bHalftimeAdmissionInvalid({halftimeTick:diagnosticB06bHalftimeTick,feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,nativeShotSide:diagnosticB06bNativeShotSide,carry:diagnosticAutonomousCarryEnabled,basicRestart:diagnosticBasicRestartEnabled,bodies:diagnosticPlayerBodyCollidersEnabled,shared:diagnosticSharedContactEventsEnabled,shotAttacker:diagnosticResearchShotAttacker,controlReceiver:diagnosticResearchControlReceiver,defensiveSide:diagnosticResearchDefensiveSide,keeperSide:diagnosticResearchGoalkeeperSaveSide})))
   throw new TypeError('B06b isolated source-only native 60Hz halftime required');
  let scenario;
  if(labFixtureRequest.requiresExactShotStart){
    // Manual presets retain their +/-48m limit. Only the already validated
    // isolated native shooter may start closer to the goal line, and only
    // at the exact deterministic stationary/rolling start for its side/seed.
    const expected=resolveLabShotStart(diagnosticSmallSidedSide,INITIAL_PLAYERS,labFixtureRequest.options);
    const candidate=normalizeScenarioWithinBounds(input,{...BOUNDS,x:52.5-BALL_RADIUS});
    if(['preset','seed',...FIELDS].some(key=>candidate[key]!==expected[key]))
      throw new RangeError(diagnosticFirstTimeShot?'First-time shot requires canonical rolling start':'Tap-in requires the canonical stationary close-range start');
    scenario=candidate;
  }else scenario=normalizeScenario(input);
  if(labM8BodyEncounterAdmissionInvalid(diagnosticResearchBodyEncounter,diagnosticPlayerBodyCollidersEnabled,diagnosticPlayerFootContactsEnabled,diagnosticSharedContactEventsEnabled,diagnosticAutonomousFixtureActionEnabled))
   throw new TypeError('M8 encounter needs body-only same-world opt-in');
 // M13: only the same original 22-body/shoe queue, NO staged encounter
 // and NO football action authority. This is never enabled by default.
 if(labM13UnstagedBodyFeedbackAdmissionInvalid(diagnosticUnstagedBodyFeedbackEnabled,diagnosticPlayerBodyCollidersEnabled,diagnosticPlayerFootContactsEnabled,diagnosticSharedContactEventsEnabled,diagnosticResearchBodyEncounter,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))
  throw new TypeError('M13 feedback requires unstaged shared Rapier without gameplay authority');
 if(labResearchShotAdmissionInvalid(diagnosticResearchShotAttacker,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled))
  throw new TypeError('Research shot needs genuine private source/action opt-in');
 if(labResearchShotBlockedLaneAdmissionInvalid(diagnosticResearchShotBlockedLane,diagnosticResearchShotAttacker))
  throw new TypeError('Blocked lane requires genuine bounded research shot');
 if(labResearchShotWideCrossAdmissionInvalid(diagnosticResearchShotWideCross,diagnosticResearchShotAttacker,diagnosticResearchShotBlockedLane,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled))
  throw new TypeError('Wide CROSS requires original exclusive Rapier shoe action');
 if(labResearchDefensiveAdmissionInvalid(diagnosticResearchDefensiveSide,diagnosticResearchDefensiveKind,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchGoalkeeperSaveSide,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))
  throw new TypeError('B03 defensive actions require exclusive original Rapier source');
 if(labResearchDefensiveKindAdmissionInvalid(diagnosticResearchDefensiveSide,diagnosticResearchDefensiveKind))
  throw new TypeError('B03 kind requires real defender research side');
 if(labResearchGoalkeeperSaveAdmissionInvalid(diagnosticResearchGoalkeeperSaveSide,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))
  throw new TypeError('Goalkeeper SAVE requires isolated original Rapier shoe action');
 if(labResearchControlSideAdmissionInvalid(diagnosticResearchControlSide,diagnosticResearchControlReceiver,diagnosticResearchControlOpponentFirst))
  throw new TypeError('AWAY CONTROL requires the genuine receiver fixture');
 if(labResearchControlOpponentAdmissionInvalid(diagnosticResearchControlOpponentFirst,diagnosticResearchControlReceiver))
  throw new TypeError('Bounded CONTROL opponent requires genuine receiver scene');
 if(typeof diagnosticResearchReceivingDecisionEnabled!=='boolean'||
    (diagnosticResearchReceivingDecisionEnabled&&(
     !diagnosticResearchReceivingCushionEnabled||
     !diagnosticResearchControlReceiver)))
  throw new TypeError('M27 applies only to original closed CONTROL M25 cushion source');
 if(typeof diagnosticResearchReceiverTapEnabled!=='boolean'||
     (diagnosticResearchReceiverTapEnabled&&(
      !diagnosticResearchReceivingDecisionEnabled||
      !diagnosticResearchReceivingCushionEnabled||
      (!diagnosticResearchControlSpaceDefender&&
       !diagnosticResearchControlContestDefender)||
      diagnosticResearchControlCloseDefender||
      diagnosticResearchControlOpponentFirst)))
   throw new TypeError('M30 requires original isolated M27 space receiving decision');
  if(typeof diagnosticResearchControlContestDefender!=='boolean'||
     (diagnosticResearchControlContestDefender&&(
      !diagnosticResearchControlReceiver||
      !diagnosticResearchReceivingCushionEnabled||
      !diagnosticResearchReceivingDecisionEnabled||
      !diagnosticResearchReceiverTapEnabled||
      diagnosticResearchControlSpaceDefender||
      diagnosticResearchControlCloseDefender||
      diagnosticResearchControlOpponentFirst)))
   throw new TypeError('M31 contested source requires isolated real M30 tap');
  if(typeof diagnosticResearchControlSpaceDefender!=='boolean'||
    (diagnosticResearchControlSpaceDefender&&(
     !diagnosticResearchControlReceiver||
     !diagnosticResearchReceivingCushionEnabled||
     diagnosticResearchControlCloseDefender||
     diagnosticResearchControlContestDefender||
     diagnosticResearchControlOpponentFirst)))
  throw new TypeError('M27 space source requires original CONTROL and M25');
 if(typeof diagnosticResearchControlCloseDefender!=='boolean'||
    (diagnosticResearchControlCloseDefender&&(
     !diagnosticResearchControlReceiver||
     !diagnosticResearchReceivingCushionEnabled||
     diagnosticResearchControlOpponentFirst)))
  throw new TypeError('M26 requires isolated CONTROL + original genuine cushion');
 if(typeof diagnosticResearchReceivingCushionEnabled!=='boolean'||
    (diagnosticResearchReceivingCushionEnabled&&(
     !diagnosticResearchControlReceiver||
     !diagnosticPlayerFootContactsEnabled||
     !diagnosticAutonomousFixtureActionEnabled||
     diagnosticSharedContactEventsEnabled||
     diagnosticPlayerBodyCollidersEnabled||
     diagnosticAutonomousCarryEnabled||
     diagnosticResearchShotAttacker!==null||
     diagnosticResearchCarrySide!==null)))
  throw new TypeError('M25 cushion requires genuine CONTROL-only Rapier action source');
 if(typeof diagnosticResearchControlReceiver!=='boolean'||
    (diagnosticResearchControlReceiver&&(
     diagnosticResearchShotAttacker!==null||
     diagnosticAutonomousCarryEnabled||
     !diagnosticPlayerFootContactsEnabled||
     !diagnosticAutonomousFixtureActionEnabled)))
  throw new TypeError('CONTROL setup must use sole private current-tick Rapier source');
 if(diagnosticResearchCarrySide!==null&&(
    !['home','away'].includes(diagnosticResearchCarrySide)||
    diagnosticResearchShotAttacker!==null||diagnosticResearchControlReceiver||
    !diagnosticPlayerFootContactsEnabled||
    !diagnosticAutonomousFixtureActionEnabled))
  throw new TypeError('CARRY setup requires bounded genuine private shoe source');
 const smallSided=resolveLabFixture(diagnosticSmallSidedSituation,
   diagnosticSmallSidedSide,INITIAL_PLAYERS,labFixtureRequest.options);
 // Locked carry exercises keep their experimental physical setup. Open
 // play uses the same ordinary ball and shoe physics for every fixture.
 const labInitialContext=resolveLabInitialContext(smallSided,{collective:diagnosticCollectiveActions});
 const isolatedCarry=labInitialContext.isolatedCarry;
 const labCarryMaterialRequest=resolveLabCarryMaterialRequest(isolatedCarry,{
  historicalCarryPhysics:diagnosticHistoricalCarryPhysics,intentDrivenSoloCarry:diagnosticIntentDrivenSoloCarryEnabled});
 if(labCarryMaterialRequest.invalidHistoricalRequest)throw new TypeError('Historical carry materials require isolated carry research');
 const historicalCarryPhysics=labCarryMaterialRequest.historicalCarryPhysics;
 // Current worlds allocate bodies for all physically present participants.
 // Original exercise admission still validates the raw historical options.
 // A voluntary action mask cannot remove torso or lower-leg geometry.
 const canonicalBodyContacts=canonicalPhysics&&labInitialContext.fixturePresent;
 const physicalBodyGuardEnabled=canonicalBodyContacts||diagnosticSmallSidedBodyGuardEnabled;
 const physicalBodyFeedbackEnabled=canonicalBodyContacts||diagnosticSmallSidedBodyFeedbackEnabled;
 const contactMaterial=nativeBallGroundContactProfile(historicalCarryPhysics);
 const pairedShoeBridge=usesNativePairedShoeBridge({activePlayerIds:labInitialContext.activePlayerIds,legacyGroundCarry:historicalCarryPhysics});
 const stagedShoes=labInitialContext.fixturePresent?labInitialContext.stagedPlayers:
  diagnosticB06bOpeningKickoffEnabled?
   initialB06bOpeningLineup(INITIAL_PLAYERS):
  diagnosticBasicRestartSource!==null?
   basicSourcePositiveRestartSetup(INITIAL_PLAYERS,
    diagnosticBasicRestartAttackSide,scenario,
    diagnosticBasicRestartSource).players:
  diagnosticResearchDefensiveSide!==null?
   initialResearchDefensiveLineup(INITIAL_PLAYERS,
    diagnosticResearchDefensiveSide,scenario,
    {kind:diagnosticResearchDefensiveKind}):
  diagnosticResearchGoalkeeperSaveSide!==null?
   initialResearchGoalkeeperSaveLineup(INITIAL_PLAYERS,
    diagnosticResearchGoalkeeperSaveSide,scenario):
  diagnosticResearchShotAttacker!==null?
  initialResearchShotLineup(INITIAL_PLAYERS,diagnosticResearchShotAttacker,
   scenario,{blockedLane:diagnosticResearchShotBlockedLane,
    wideCross:diagnosticResearchShotWideCross}):
  diagnosticResearchControlReceiver?
   initialResearchControlLineup(INITIAL_PLAYERS,scenario,
    {opponentFirst:diagnosticResearchControlOpponentFirst,
     closeDefender:diagnosticResearchControlCloseDefender,
     spaceDefender:diagnosticResearchControlSpaceDefender,
     contestDefender:diagnosticResearchControlContestDefender,
     side:diagnosticResearchControlSide}):
  diagnosticResearchCarrySide!==null?
   initialResearchCarryLineup(INITIAL_PLAYERS,diagnosticResearchCarrySide,
    scenario):
  diagnosticResearchBodyEncounter?
   initialResearchBodyEncounterLineup(INITIAL_PLAYERS,scenario,{
    sharedContactBall:diagnosticSharedContactEventsEnabled
   }):
   INITIAL_PLAYERS;
  // Restricted to isolated zero/partial/full-spin roll experiments. Default 0
  // remains byte-for-byte equivalent to the accepted ME-01 physics-v4 path.
  if (typeof diagnosticInitialRollFraction !== 'number' ||
      !Number.isFinite(diagnosticInitialRollFraction) ||
      diagnosticInitialRollFraction < 0 || diagnosticInitialRollFraction > 1)
    throw new RangeError('Invalid diagnostic initial roll fraction');
  if (diagnosticInitialRollFraction !== 0 &&
      (scenario.preset !== 'roll' || scenario.z !== 0 || scenario.vz !== 0))
    throw new RangeError('Initial rolling spin is only available in grounded roll diagnostics');
  // ME-PHYS-05: sensitivity tests may vary ONLY rolling resistance on the
  // grounded roll scenario; normal LAB/production physics stays at 0.8 m/s².
  if(typeof diagnosticGrassRollDecelerationMps2 !== 'number' ||
     !Number.isFinite(diagnosticGrassRollDecelerationMps2) ||
     diagnosticGrassRollDecelerationMps2 < 0.3 ||
     diagnosticGrassRollDecelerationMps2 > 2)
    throw new RangeError('Invalid diagnostic grass rolling deceleration');
  if (diagnosticGrassRollDecelerationMps2 !== GRASS_ROLL_DECELERATION &&
      (scenario.preset !== 'roll' || scenario.z !== 0 || scenario.vz !== 0))
    throw new RangeError('Grass resistance sensitivity requires grounded roll diagnostics');
  if(typeof diagnosticAirDragCd !== 'number' || !Number.isFinite(diagnosticAirDragCd) ||
     diagnosticAirDragCd<0 || diagnosticAirDragCd>0.6)
    throw new RangeError('Invalid diagnostic air drag coefficient');
  if(diagnosticAirDragCd!==0 && scenario.preset!=='launch')
    throw new RangeError('Air drag sensitivity is only available for launch diagnostics');
  if(!['none','speed-dependent'].includes(diagnosticAirDragModel))
    throw new RangeError('Invalid diagnostic air drag model');
  if(diagnosticAirDragModel!=='none' && scenario.preset!=='launch')
    throw new RangeError('Speed-dependent drag is only available for launch diagnostics');
  if(diagnosticAirDragModel!=='none' && diagnosticAirDragCd!==0)
    throw new RangeError('Diagnostic drag modes are mutually exclusive');
  // A single experimental literature-informed candidate is restricted to
  // independently launched diagnostics, never ordinary LAB/gameplay worlds.
  if(!['none','literature-2011'].includes(diagnosticAerodynamicProfile))
    throw new RangeError('Invalid diagnostic aerodynamic profile');
  if(diagnosticAerodynamicProfile!=='none'){
    if(scenario.preset!=='launch')
      throw new RangeError('Literature aerodynamic profile requires a launch diagnostic');
    if(diagnosticAirDragModel!=='none'||diagnosticAirDragCd!==0||
       !diagnosticMagnusLiftEnabled)
      throw new RangeError('Literature aerodynamic profile conflicts with independent force switches');
    if(diagnosticMagnusSpinRadS===null)
      throw new RangeError('Literature aerodynamic profile requires explicit physical spin (zero permitted)');
  }
  // ME-PHYS-10: diagnostics may keep the SAME physical initial spin while
  // toggling lift OFF in the no-force and drag-only matched controls.
  if(typeof diagnosticMagnusLiftEnabled!=='boolean')
    throw new RangeError('Invalid diagnostic Magnus lift switch');
  // Lift cannot leak into ordinary launches or non-launch LABs. Explicitly
  // frozen spin is an isolated diagnostic, not a new scenario/roster attribute.
  let magnusSpin=null;
  if(diagnosticMagnusSpinRadS!==null){
    const value=diagnosticMagnusSpinRadS;
    if(!value || typeof value!=='object' || Array.isArray(value) ||
      Object.keys(value).length!==3 ||
      ['x','y','z'].some(k=>!Object.hasOwn(value,k) ||
        typeof value[k]!=='number'||!Number.isFinite(value[k])) ||
      Math.hypot(value.x,value.y,value.z)>MAGNUS_SPIN_LIMIT_RAD_S)
      throw new RangeError('Invalid diagnostic Magnus spin vector');
    if(scenario.preset!=='launch')
      throw new RangeError('Magnus spin is only available for launch diagnostics');
    // ME-PHYS-10 allows Cd(v) and lift to coexist in disposable launch-only
    // worlds. The existing fixed-Cd and drag-free cases remain unchanged.
    magnusSpin=Object.freeze({x:value.x,y:value.y,z:value.z});
  }
  if(!diagnosticMagnusLiftEnabled && !magnusSpin)
    throw new RangeError('Disabling Magnus lift requires a diagnostic spin vector');
  // ME-PHYS-23: launch-only spin sensitivity; never normal gameplay.
  if(typeof diagnosticSpinDecayRatePerS!=='number' ||
     !Number.isFinite(diagnosticSpinDecayRatePerS) ||
     diagnosticSpinDecayRatePerS<0 || diagnosticSpinDecayRatePerS>1)
    throw new RangeError('Invalid diagnostic in-flight spin decay rate');
  if(diagnosticSpinDecayRatePerS!==0 &&
     (scenario.preset!=='launch' || !magnusSpin ||
      Math.hypot(magnusSpin.x,magnusSpin.y,magnusSpin.z)<1e-8))
    throw new RangeError('Spin decay requires an independently launched diagnostic with nonzero spin');
  const diagnosticOptions=Object.freeze({
    canonicalPhysicalProfile,
    diagnosticInitialRollFraction, diagnosticGrassRollDecelerationMps2,
    canonicalBehaviorProfile,
    diagnosticAirDragCd, diagnosticAirDragModel,diagnosticAerodynamicProfile,
    diagnosticMagnusSpinRadS:magnusSpin,
    diagnosticMagnusLiftEnabled,diagnosticSpinDecayRatePerS,
    diagnosticPlayerFootContactsEnabled,diagnosticPlayerBodyCollidersEnabled,
    diagnosticSharedContactEventsEnabled,
    diagnosticResearchBodyEncounter,diagnosticUnstagedBodyFeedbackEnabled,
    diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticLatestLabDynamics,diagnosticGroundLeadEnabled,diagnosticGroundControlMode,diagnosticMovingGroundReceiver,diagnosticIsolatedShotProfile,diagnosticFirstTimeShot,
    diagnosticResearchShotAttacker,diagnosticResearchShotBlockedLane,
    diagnosticResearchShotWideCross,diagnosticResearchGoalkeeperSaveSide,
    diagnosticResearchDefensiveSide,diagnosticResearchDefensiveKind,
    diagnosticBasicRestartEnabled,diagnosticBasicRestartSource,
    diagnosticBasicRestartAttackSide,
    diagnosticB06bHalftimeTick,diagnosticB06bNativeShotSide,
    diagnosticSmallSidedSituation,diagnosticSmallSidedSide,
    diagnosticSmallSidedVariantIndex,diagnosticCarryRunwayStart,
    diagnosticSoloShoeWidthScale,
    diagnosticSoloShoeLengthScale,diagnosticSoloRecoveryStepScale,
    diagnosticSoloSprintCadenceScale,diagnosticSoloSprintLateralTrackScale,
    diagnosticSoloSprintActiveFootReleaseM,
    diagnosticIntentDrivenSoloCarryEnabled,diagnosticHistoricalCarryPhysics,
    diagnosticNativeFixedCarryResearchEnabled,
    diagnosticSmallSidedBodyGuardEnabled,diagnosticCollectiveActions,diagnosticKeeperSingleShot,diagnosticDirectedDribble,
     diagnosticSmallSidedBodyFeedbackEnabled,
    diagnosticB06bGoalRestartEnabled,diagnosticB06bOpeningKickoffEnabled,
    diagnosticResearchControlReceiver,diagnosticResearchControlSide,
    diagnosticResearchControlOpponentFirst,diagnosticResearchReceivingCushionEnabled,
    diagnosticResearchReceivingDecisionEnabled,diagnosticResearchReceiverTapEnabled,
    diagnosticResearchControlCloseDefender,
    diagnosticResearchControlSpaceDefender,
     diagnosticResearchControlContestDefender,diagnosticResearchCarrySide
  });
  const world = new RAPIER.World(GRAVITY);
  world.timestep = FIXED_DT;
  // XY = field surface. Physics Z = center height, scenario Z = bottom clearance.
  // The floor top is exactly z=0 and a grounded ball center starts at its radius.
  // Current gameplay: the real playing surface continues past painted
  // boundary lines. A grounded sphere must remain supported while its
  // trailing edge crosses the line (centre at half-length + radius).
  // Otherwise the collider edge can tip the ball down and turn a valid
  // rolling goal into a below-ground goal-line exit. Keep the B05 full-ball
  // crossing geometry, in-field rolling resistance and old diagnostics
  // unchanged. This is surface geometry, not a goal-specific correction.
  const groundSurfaceMode=resolveLabGroundSurfaceMode(diagnosticLatestLabDynamics||canonicalPhysics);
  const groundDesc = RAPIER.ColliderDesc.cuboid(...nativeBallGroundSurfaceHalfExtents(groundSurfaceMode));
  const ground = groundDesc
    .setTranslation(0, 0, -0.2).setFriction(contactMaterial.groundFriction).setRestitution(contactMaterial.groundRestitution);
  const groundCollider=world.createCollider(ground);
  const desc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(scenario.x, scenario.y, toCenterHeight(scenario.z))
    .setLinvel(scenario.vx, scenario.vy, scenario.vz)
    .setCcdEnabled(true);
  const body = world.createRigidBody(desc);
  // Mass is NOT density: the old density=0.4 produced only ~2.23 grams.
  // Model the ball as a thin spherical shell for mass moment of inertia,
  // I=(2/3)*m*r². Rapier's physical collider remains an 11cm sphere.
  const ballShape=RAPIER.ColliderDesc.ball(BALL_RADIUS)
    .setMassProperties(BALL_MASS_KG,
      {x: 0, y: 0, z: 0},
      {x: BALL_INERTIA_KG_M2, y: BALL_INERTIA_KG_M2, z: BALL_INERTIA_KG_M2},
      {w: 1, x: 0, y: 0, z: 0})
    .setFriction(contactMaterial.ballFriction).setRestitution(contactMaterial.ballRestitution);
  // In M9 only, category 0x1 shoes/ball can interact with each other
  // and ground but NOT player-body category 0x20. Default path untouched.
  if(diagnosticSharedContactEventsEnabled)
   ballShape.setCollisionGroups(0x00010001);
  const ballCollider=world.createCollider(ballShape,body);
  const measuredInertia = body.principalInertia();
  const ballProperties = Object.freeze({
    massKg: body.mass(),
    principalInertiaKgM2: Object.freeze({
      x: measuredInertia.x, y: measuredInertia.y, z: measuredInertia.z
    })
  });
  if (Math.abs(ballProperties.massKg - BALL_MASS_KG) > 1e-4 ||
      Object.values(ballProperties.principalInertiaKgM2)
        .some(value => !Number.isFinite(value) || Math.abs(value - BALL_INERTIA_KG_M2) > 1e-5))
    throw new Error('Rapier match-ball mass/inertia mismatch');
  // M9 shared mode owns exactly ONE Rapier queue. Pre-existing action labs
  // still create their own unshared shoe queue with byte-stable callbacks.
  const sharedContactQueue=diagnosticSharedContactEventsEnabled?
   new RAPIER.EventQueue(true):null;
  const shoeBridge=diagnosticPlayerFootContactsEnabled?
    createPrivateRapierFootContactBridge(RAPIER,world,ballCollider,stagedShoes,
     {...(sharedContactQueue?{sharedQueue:sharedContactQueue}:{}),
      ...(pairedShoeBridge?{nativeCarryStride:true,currentCarryCycle:!diagnosticNativeFixedCarryResearchEnabled,bodyRelativeCarryStance:diagnosticBodyRelativeCarryStance}:{}),
      ...resolveLabShoeConstructionContext(smallSided,{
       pairedShoeBridge,isolatedCarry,firstTimeShot:diagnosticFirstTimeShot,
       isolatedShotProfile:diagnosticIsolatedShotProfile,directedDribble:diagnosticDirectedDribble,
       ballRadius:BALL_RADIUS,historicalCarryPhysics,
       soloTuning:{
        soloShoeWidthScale:diagnosticSoloShoeWidthScale,
        soloShoeLengthScale:diagnosticSoloShoeLengthScale,
        soloRecoveryStepScale:diagnosticSoloRecoveryStepScale,
        soloSprintCadenceScale:diagnosticSoloSprintCadenceScale,
        soloSprintLateralTrackScale:diagnosticSoloSprintLateralTrackScale,
        soloSprintActiveFootReleaseM:diagnosticSoloSprintActiveFootReleaseM
       },intentDrivenSoloCarry:diagnosticIntentDrivenSoloCarryEnabled}),
      ...(canonicalBodyContacts?{canonicalBodyContacts:true}:{}),
      ...(physicalBodyGuardEnabled?{
       isolatedPhysicalBodies:true
      }:{})}):null;
  // All 22 real body colliders remain isolated from ball, shoes and grass.
  const bodyBridge=diagnosticPlayerBodyCollidersEnabled?
    createPrivateRapier22BodyBridge(RAPIER,world,stagedShoes,{
     controlledEncounter:diagnosticResearchBodyEncounter,
     unstagedFeedback:diagnosticUnstagedBodyFeedbackEnabled,
     ...(sharedContactQueue?{sharedQueue:sharedContactQueue}:{})
    }):null;
  // SE-04B.23: configuration translates the fixture, native contacts and
  // action execution still require their original independent physical gates.
  const {nativeFundamentals,aerialSequence,aerialRestriction,aerialSurfaces,nativeAerialEnabled,keeperSequence}=resolveLabPhysicalActionPolicy(smallSided,{
   collective:diagnosticCollectiveActions,keeperSingleShot:diagnosticKeeperSingleShot,
   directedDribble:diagnosticDirectedDribble,duelTackleProfile:diagnosticDuelTackleProfile,commonRestrictedDuel});
  const bodyGuardContext=resolveLabBodyGuardConstructionContext(smallSided,{
   bodyGuardEnabled:physicalBodyGuardEnabled});
  const smallBodyGuard=physicalBodyGuardEnabled?
   createSmallSidedNativeBodyGuard(RAPIER,world,ballCollider,
     stagedShoes,bodyGuardContext.activeIds,{
      feedbackEnabled:physicalBodyFeedbackEnabled,fullFieldNative:bodyGuardContext.fullFieldNative,aerialEnabled:nativeAerialEnabled,aerialSurface:aerialRestriction,allowedFundamentals:nativeFundamentals,
      canonicalBodyContacts,
      ...(historicalCarryPhysics?{
       dribbleGroundBallCentreZ:BALL_RADIUS
      }:{})
     }):null;
  // All physically enabled keepers use the original native glove and grip
  // controller. Isolated one-shot fixtures retain their additional challenge
  // constraint. Each keeper has separate dive state; own penalty-area grip
  // geometry excludes simultaneous legal holds by opposing keepers.
  const {nativeKeeperActors,nativeOpenPlayIds:keeperOpenPlayIds}=resolveLabKeeperConstructionContext(
   smallSided,stagedShoes,{bodyGuardEnabled:!!smallBodyGuard,collective:diagnosticCollectiveActions||canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE});
  const keeperDives=nativeKeeperActors.map(p=>createNativeKeeperDive(RAPIER,world,ballCollider,p,body,
    {closeChallengeEnabled:diagnosticKeeperSingleShot,
     nativeOpenPlayIds:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?smallSided.activeIds:keeperOpenPlayIds,
     ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?
      {nativeCloseChallengeAllowed:nativeKeeperCloseChallengeAllowed(nativeFundamentals)}:{}),
     allowedFundamentals:nativeFundamentals,keeperSequence}));
  const keeperReceiptMode=resolveLabKeeperReceiptMode(diagnosticCollectiveActions);
  const keeperDive=keeperReceiptMode==='isolated'?(keeperDives[0]??null):null;
  const keeperSnapshots=()=>Object.freeze(keeperDives.map(controller=>controller.snapshot()));
  const {collectiveContext,directedDuelSide}=resolveLabObserverConstructionContext(smallSided,stagedShoes,{
   collective:diagnosticCollectiveActions||canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE,directedDribble:diagnosticDirectedDribble});
  const collectiveObserver=collectiveContext?createNativeBallControlObserver(
   collectiveContext.activeIds,collectiveContext.outfieldIds,nativeFundamentals,
   {commonRecovery:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE}):null;
  const duelTransition=diagnosticDirectedDribble?createDribbleTransitionObserver(directedDuelSide,diagnosticDuelTackleProfile,
   canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?collectiveObserver:null):null;
  let sharedCollisionEventsLastTick=0,sharedForceEventsLastTick=0;
  const actionExecutor=diagnosticAutonomousFixtureActionEnabled?
    createPrivatePhysicalActionExecutor({
      ballBody:body,shoeBridge,ballRadiusM:BALL_RADIUS,latestLabDynamics:diagnosticLatestLabDynamics,allowedFundamentals:nativeFundamentals,aerialSequence,
      physicalBodyGuardEnabled,canonicalBodyContacts,
      canonicalBehaviorProfile,
      canonicalGroundLeadDecelerationMps2:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?
       diagnosticGrassRollDecelerationMps2:null,
      ...resolveLabExecutorContext(smallSided,{
       keeperSingleShot:diagnosticKeeperSingleShot,autonomousCarry:diagnosticAutonomousCarryEnabled,
       isolatedCarry,collective:diagnosticCollectiveActions,directedDribble:diagnosticDirectedDribble,
       isolatedShotProfile:diagnosticIsolatedShotProfile,firstTimeShot:diagnosticFirstTimeShot,canonicalBehaviorProfile}),
      intentDrivenSoloCarry:diagnosticIntentDrivenSoloCarryEnabled,
      nativeFixedCarryResearch:diagnosticNativeFixedCarryResearchEnabled,
      nativeFixedSprintLongStride:diagnosticNativeFixedSprintLongStrideEnabled,
      nativeActionPolicy:diagnosticCollectiveActions,
      ...resolveLabExecutorDeliveryContext({
       lead:diagnosticGroundLeadEnabled,deceleration:diagnosticGrassRollDecelerationMps2,
       control:diagnosticGroundControlMode,cushion:diagnosticResearchReceivingCushionEnabled,
       decision:diagnosticResearchReceivingDecisionEnabled,tap:diagnosticResearchReceiverTapEnabled,
       side:diagnosticResearchControlSide})
    }):null;
  // A ball rolling in +X has angular velocity +Y; at its bottom contact
  // v_contact=(vx-r*omegaY, vy+r*omegaX). Match zero/half/full contact slip.
  // No setter is invoked for the default zero-spin path.
  if (diagnosticInitialRollFraction > 0)
    body.setAngvel({
      x: -scenario.vy / BALL_RADIUS * diagnosticInitialRollFraction,
      y: scenario.vx / BALL_RADIUS * diagnosticInitialRollFraction,
      z: 0
    }, true);
  if(magnusSpin)body.setAngvel(magnusSpin,true);
  let tick = 0;
  let keeperSingleShotTick=null;
  let curledShotFlight=false;
  let disposed = false;
  let basicRestartTick = -1;
  // Only the private full-field native session exposes its own original
  // referee ticket; an externally assembled boundary object is not authority.
  const labRuntimeContext=resolveLabRuntimeContext(smallSided,{
   collective:diagnosticCollectiveActions,keeperSingleShot:diagnosticKeeperSingleShot});
  const blockWitnessMode=resolveLabBlockWitnessMode(diagnosticCollectiveActions);
  const nativeMatchReferee=labRuntimeContext.refereeEnabled?createBasicMatchRefereeB05({allowedFundamentals:nativeFundamentals,diagnosticPeriodAuthority}):null;
  const restartMask=createNativeRestartMask({fullField:!!nativeMatchReferee,boundaryEnabled:diagnosticBasicRestartEnabled,boundaryType:diagnosticBasicRestartSource,kickoffEnabled:diagnosticB06bHalftimeTick!==null});
  let nativeRestartPending=null,nativeRestartTake=null,nativeMatchFrame=null,nativeThrowHands=null;
  let nativePlayedTicks=0,nativeOpeningPlacement=null,nativeOpeningTake=null,nativeHalfPlacement=null,nativeHalfTake=null,nativeAttackPolarity=1;
  let diagnosticFirstEnd=null,diagnosticFinalEnd=null;
  let b06bOpeningKickoff=null,b06bHalftimePlacement=null,b06bKickoff=null;
  let b06bGoalPending=null,b06bGoalLastTick=-1,b06bGoalPausedTicks=0;
  let b05bOutboundAction=null,b05bTake=null,b05bRestartTicket=null;
  const b05bSource=diagnosticBasicRestartSource===null?null:
   basicSourcePositiveRestartSetup(INITIAL_PLAYERS,
    diagnosticBasicRestartAttackSide,scenario,
    diagnosticBasicRestartSource);
  function applyGrassRollingResistance() {
    // Rapier collider friction resists sliding but an already-rolling sphere can
    // retain constant speed. Apply a surface-only energy loss per fixed tick.
    const p = body.translation(), v = body.linvel();
    if (p.z > BALL_RADIUS + 0.02 || Math.abs(v.z) > 0.25 ||
        Math.abs(p.x) >= 52.5 - BALL_RADIUS || Math.abs(p.y) >= 34 - BALL_RADIUS)
      return; // Keep airborne motion (and off-pitch fall) unaffected.
    const speed = Math.hypot(v.x, v.y);
    if (!(speed > 0)) return;
    const remaining = Math.max(0, speed - diagnosticGrassRollDecelerationMps2 * FIXED_DT);
    const ratio = remaining < ROLL_STOP_SPEED ? 0 : remaining / speed;
    body.setLinvel({x: v.x * ratio, y: v.y * ratio, z: v.z}, false);
    // Brake rolling spin as well; otherwise contact friction can feed residual
    // rotation back into horizontal motion even after the translation stops.
    const spin = body.angvel();
    body.setAngvel({x: spin.x * ratio, y: spin.y * ratio, z: spin.z}, false);
  }
  // CROSS-01 read-only observation of the original post-step Rapier
  // ground/ball pair. No collider, event queue, solver or force change.
  function crossGroundContactSnapshot(){
   if(disposed||!labRuntimeContext.crossGroundContactEnabled)
    throw new TypeError('Original isolated cross ground contact required');
   let geometricContacts=0,solverContacts=0;
   world.contactPair(ballCollider,groundCollider,m=>{
    geometricContacts+=m.numContacts();
    solverContacts+=m.numSolverContacts();
   });
   return Object.freeze({tick,geometricContacts,solverContacts,
    nativeGroundPair:solverContacts>0,readOnly:true});
  }
  function snapshot() {
    if (disposed) throw new Error('Engine has been disposed');
    const p = body.translation(), v = body.linvel();
    return Object.freeze({
      version: ENGINE_VERSION,
      tick,
      time: tick * FIXED_DT,
      ball: Object.freeze({
        position: Object.freeze({x: p.x, y: p.y, z: p.z}),
        velocity: Object.freeze({x: v.x, y: v.y, z: v.z})
      }),
      nearGround: p.z <= BALL_RADIUS + 0.01
    });
  }
  // Read-only diagnostic access; does not alter canonical snapshots or physics.
  function angularVelocity() {
    if (disposed) throw new Error('Engine has been disposed');
    const a=body.angvel();
    return Object.freeze({x:a.x,y:a.y,z:a.z});
  }
  const carryContactObserver=pairedShoeBridge&&actionExecutor?createNativeCarryContactObserver():null;
  const labRuntimeDeliveryEvidence=resolveLabRuntimeDeliveryEvidenceContext({
   firstTimeShot:diagnosticFirstTimeShot,shotProfile:diagnosticIsolatedShotProfile,
   groundControlMode:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?'contextual':diagnosticGroundControlMode});
  const labCurledShotFlight=labCurledShotFlightEnabled(diagnosticIsolatedShotProfile);
  const canonicalActionRecorder=createCanonicalActionRecorder();
  let recorderShot=null;
  if(nativeMatchReferee)nativeMatchReferee.observe({physics:snapshot(),
    playerFrame:{tick:0,players:stagedShoes},foot:shoeBridge.snapshot(),solver:null});
  function step(playerFrame,restartPlacement=null) {
    if (disposed) throw new Error('Engine has been disposed');
    const restarting=nativeRestartPending!==null;
    if(nativeMatchReferee&&(playerFrame?.attackPolarity??1)!==nativeAttackPolarity)
     throw new TypeError('Native movement and core attack directions must agree');
    if(restarting?restartPlacement!==nativeRestartPending:restartPlacement!==null)
     throw new Error('Native dead ball placed; authenticated restart take required');
    if(diagnosticNativeOpeningRequired&&!nativeOpeningTake&&!restarting)
     throw new Error('Native opening live gate requires authenticated kickoff');
    if(diagnosticPeriodAuthority){
     const a=diagnosticPeriodAuthority();
     if(a.blocked||diagnosticFinalEnd||a.state?.physicalTick!==tick||a.state.totalLiveTicks!==nativePlayedTicks||tick>=a.physicalBudgetTicks||
        a.state.phase==='awaiting-period'&&!restarting||a.state.phase==='complete')
      throw new Error('A3 diagnostic physical gate closed');
    }
    if(!diagnosticPeriodAuthority&&diagnosticNativeHalfTicks!==null&&!restarting&&(
     nativePlayedTicks>=2*diagnosticNativeHalfTicks||
     nativePlayedTicks===diagnosticNativeHalfTicks&&!nativeHalfTake&&
     (!nativeMatchReferee.snapshot().lastEvent||nativeMatchReferee.snapshot().restartApplied)))
     throw new Error('Native regulation live gate closed at period boundary');
    const refereeGate=nativeMatchReferee?.snapshot();
    if(refereeGate&&!restarting&&refereeGate.lastEvent&&!refereeGate.restartApplied&&refereeGate.periodEndCancelledEventTick!==refereeGate.lastEvent.tick)
     throw new Error('Native full-ball exit requires verified restart placement');
    if(!shoeBridge&&!bodyBridge&&playerFrame!==undefined)
      throw new TypeError('Canonical player frame requires explicit physics opt-in');
    if(bodyBridge&&playerFrame===undefined)
      throw new TypeError('Rapier body probe requires original current player frame');
    // Private current Rapier state is captured before the only world.step().
    // The bridge never manufactures an event, impulse or match possession.
    const preStepBall=shoeBridge?snapshot().ball:null;
    const previousStrike=labRuntimeDeliveryEvidence.previousStrike?
     actionExecutor?.actionSnapshot():null;
    const previousPass=!restarting&&pairedShoeBridge?actionExecutor?.actionSnapshot():null;
    const previousReception=!restarting&&pairedShoeBridge&&labRuntimeDeliveryEvidence.reception?
     actionExecutor?.latestReceptionSnapshot():null;
    if(shoeBridge)shoeBridge.prepare(playerFrame,tick+1,preStepBall,
     previousStrike?.firstTimeShotEvidence?previousStrike:null,
     previousPass?.action==='pass'&&previousPass.tick===tick?previousPass:null,
     previousReception?.tick===tick?previousReception:null);
    if(bodyBridge)bodyBridge.prepare(playerFrame,tick+1);
    if(smallBodyGuard)smallBodyGuard.prepare(playerFrame,tick+1,preStepBall,restarting);
    for(const controller of keeperDives)controller.prepare(playerFrame,tick+1,preStepBall,actionExecutor?.actionSnapshot(),restarting,nativeAttackPolarity);
    if(restarting&&nativeThrowHands)nativeThrowHands.prepare(playerFrame,tick+1);
    // User forces are persistent in Rapier. Clear the previous tick's drag
    // BEFORE computing this tick's force, and never apply it on the grass.
    // The default=0 branch is identical to the accepted physics-v4 path.
    if(canonicalPhysics){
      // One current physical law. Clear the preceding user force, then use
      // measured Rapier position, velocity and spin. The legacy experiment
      // branch below is retained solely for its separately identified path.
      body.resetForces(false);
      const force=canonicalNativeBallLift(body.translation(),body.linvel(),body.angvel());
      if(force.x||force.y||force.z)body.addForce(force,true);
    }else if(diagnosticAirDragCd>0 || diagnosticAirDragModel==='speed-dependent' ||
       diagnosticAerodynamicProfile!=='none' || magnusSpin || labCurledShotFlight){
      body.resetForces(false);
      const position=body.translation(),v=body.linvel();
      if(position.z>BALL_RADIUS+0.02){
        const speed=Math.hypot(v.x,v.y,v.z);
        if(speed>0){
          if(diagnosticAerodynamicProfile==='literature-2011'){
            // Exactly one bounded hybrid force, computed from *actual*
            // translational and angular Rapier velocities on each 60Hz tick.
            const f=literatureCandidateForces(v,body.angvel(),{
              radiusM:BALL_RADIUS,densityKgM3:AIR_DENSITY_KG_M3,
              areaM2:BALL_FRONTAL_AREA_M2
            }).force;
            body.addForce(f,true);
          }else{
          const cd=diagnosticAirDragModel==='speed-dependent'?
            speedDependentDragCd(speed):diagnosticAirDragCd;
          // Preserve the accepted fixed and variable Cd force paths. Magnus
          // adds a separate perpendicular force, from ACTUAL Rapier spin.
          if(cd>0){
            const magnitude=-0.5*AIR_DENSITY_KG_M3*cd*
              BALL_FRONTAL_AREA_M2*speed;
            body.addForce({x:magnitude*v.x,y:magnitude*v.y,z:magnitude*v.z},true);
          }
          if((magnusSpin || curledShotFlight) && diagnosticMagnusLiftEnabled){
            const lift=magnusLift(v,body.angvel(),{
              radiusM:BALL_RADIUS,densityKgM3:AIR_DENSITY_KG_M3,
              areaM2:BALL_FRONTAL_AREA_M2
            }).force;
            if(lift.x || lift.y || lift.z)body.addForce(lift,true);
          }
          } // Only one aerodynamic model applies to this disposable world.
        }
      }
    }
    if(sharedContactQueue){
      // The SINGLE original-world step emits native collider events once.
      // Capture immutable measurements BEFORE any observer can drain them.
      world.step(sharedContactQueue);
      const collisions=[],forces=[];
      sharedContactQueue.drainCollisionEvents((a,b,started)=>{
       collisions.push(Object.freeze({a,b,started}));
      });
      sharedContactQueue.drainContactForceEvents(e=>{
       const v=e.totalForce(),d=e.maxForceDirection();
       forces.push(Object.freeze({
        a:e.collider1(),b:e.collider2(),
        force:Object.freeze({x:v.x,y:v.y,z:v.z}),
        direction:Object.freeze({x:d.x,y:d.y,z:d.z}),
        magnitude:e.totalForceMagnitude(),
        maxMagnitude:e.maxForceMagnitude()
       }));
      });
      const shared=Object.freeze({
       collisions:Object.freeze(collisions),
       forces:Object.freeze(forces)
      });
      shoeBridge.observe(tick+1,preStepBall,{
       position:body.translation(),velocity:body.linvel()
      },shared);
      bodyBridge.observe(tick+1,shared);
      sharedCollisionEventsLastTick=collisions.length;
      sharedForceEventsLastTick=forces.length;
    }else if(shoeBridge){
      world.step(shoeBridge.eventQueue);
      shoeBridge.observe(tick+1,preStepBall,{
        position:body.translation(),velocity:body.linvel()
      });
    }else if(bodyBridge){
      world.step(bodyBridge.eventQueue);
      bodyBridge.observe(tick+1);
    }else world.step();
    // This is read exclusively from native post-step Rapier solver contact
    // manifolds. Never inject player collisions or attribute a goal/possession.
    if(smallBodyGuard)smallBodyGuard.observe(tick+1);
    const physicalBallConflict=!!(shoeBridge?.snapshot().active.length||smallBodyGuard?.snapshot().lowerLegBallContacts.length||
     smallBodyGuard?.snapshot().headBallContacts?.length||smallBodyGuard?.snapshot().aerialControlContacts?.length);
    const sequenceInterrupted=keeperSequence!==null&&nativeKeeperSequenceInterrupted(keeperSequence,shoeBridge.snapshot().started,shoeBridge.snapshot().active,[...smallBodyGuard.snapshot().lowerLegBallContacts,...(smallBodyGuard.snapshot().headBallContacts??[]),...(smallBodyGuard.snapshot().aerialControlContacts??[])]);
    // Snapshot every glove and held joint before any keeper can apply an
    // intentional impulse or release; iteration order cannot confer authority.
    const handEvidence=keeperDives.map(controller=>controller.contactEvidence(tick+1));
    const postSolverVelocity=Object.freeze({...body.linvel()});
    for(let i=0;i<keeperDives.length;i++)keeperDives[i].observe(tick+1,postSolverVelocity,{
     otherBallContact:nativeKeeperCompetingContact(physicalBallConflict,handEvidence,i),sequenceInterrupted});
    // Exponential airborne-only decay after integration; zero rate preserves
    // the original physics-v4 path without any angular-velocity setter.
    if(diagnosticSpinDecayRatePerS>0 &&
       body.translation().z>BALL_RADIUS+0.02){
      const a=body.angvel(),ratio=Math.exp(-diagnosticSpinDecayRatePerS*FIXED_DT);
      body.setAngvel({x:a.x*ratio,y:a.y*ratio,z:a.z*ratio},true);
    }
    applyGrassRollingResistance();
    const collectiveSolverVelocity=collectiveObserver?Object.freeze({...body.linvel()}):null;
    tick += 1;
    if(diagnosticNativeHalfTicks!==null&&!restarting)nativePlayedTicks++;
    const hands=collectiveObserver?keeperSnapshots():[];
    const distribution=hands.find(k=>k.distribution?.tick===tick)?.distribution??null;
    const labKeeperSingleShotPhase=resolveLabKeeperSingleShotPhase(diagnosticKeeperSingleShot,keeperSingleShotTick);
    // Same tick, same private Rapier ball, exclusively from observed shoe
    // START. The ordinary physics and contact-only modes never kick.
    if(actionExecutor)actionExecutor.apply(tick,playerFrame,{
      duelTransition:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&diagnosticCollectiveActions?null:duelTransition?.snapshot()??null,
      collectiveControl:diagnosticCollectiveActions?collectiveObserver.snapshot():null,keeperDistribution:distribution,attackPolarity:nativeAttackPolarity,
      ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?{canonicalControl:collectiveObserver.snapshot()}:{}),
      ...(nativeAerialEnabled?{aerialEvidence:smallBodyGuard.snapshot().aerial,
       aerialConflict:smallBodyGuard.snapshot().lowerLegBallContacts.length>0||hands.some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick)}:{}),
      priorNativeBall:preStepBall,
      ...(labRuntimeDeliveryEvidence.priorVelocity?{priorNativeBallVelocity:preStepBall.velocity}:{}),
      suppressOriginalAction:restarting||playerFrame.smallSidedMovementDecisions?.some(d=>d.soleBrakeTrial?.dispatched===true&&
        (canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||shoeBridge.snapshot().started.includes(d.id)))===true||labB06bOriginalActionSuppressed(diagnosticB06bNativeShotSide,b06bGoalPending,b06bHalftimePlacement,b06bKickoff)||
       canonicalBehaviorProfile===null&&(labKeeperSingleShotPhase==='recorded'&&
        shoeBridge.snapshot().started.includes(labRuntimeContext.keeperSingleShotActorId)),
      suppressPhysicalBodyContact:smallBodyGuard?.snapshot()
       .lowerLegBallContacts.length>0||(smallBodyGuard?.snapshot().headBallContacts?.length??0)>0||(smallBodyGuard?.snapshot().aerialControlContacts?.length??0)>0||keeperDives.some(controller=>controller.snapshot().contact===true||controller.snapshot().catchState?.active===true||controller.snapshot().distribution?.tick===tick||controller.snapshot().boundedRelease?.tick===tick)
    });
    if(carryContactObserver){
     const reception=actionExecutor.latestReceptionSnapshot();
     const soleBrakeActor=playerFrame.smallSidedMovementDecisions?.find(d=>d.soleBrakeTrial?.dispatched===true);
      carryContactObserver.observe({physicsTick:tick,nativePairedFootEvidence:shoeBridge.snapshot().nativePairedFeet,
       ...(soleBrakeActor?{nativeSoleBrakeSample:shoeBridge.nativeSoleBrakeObservation(soleBrakeActor.id)}:{}),
      nativeActionContactSolver:shoeBridge.solver(),smallSidedMovementDecisions:playerFrame.smallSidedMovementDecisions,
      smallSidedNativeBodyGuard:smallBodyGuard?.snapshot(),action:actionExecutor.actionSnapshot(),
      blocked:restarting||reception?.tick===tick&&reception.actualPhysicsImpulseApplied===true||keeperSnapshots().some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick)});
    }
    if(collectiveObserver){
     const shoe=shoeBridge.snapshot(),physical=smallBodyGuard.snapshot();
     const handStarts=hands.filter(x=>x.contactStarted).map(x=>x.keeperId);
     const handContacts=hands.filter(x=>x.contact||x.catchState?.active).map(x=>x.keeperId);
     collectiveObserver.observe({tick,players:playerFrame.players,ball:{position:body.translation(),velocity:body.linvel()},starts:shoe.started,active:shoe.active,
      bodyStarts:[...physical.lowerLegBallStarts,...(physical.headBallStarts??[]),...(physical.aerialControlStarts??[]),...handStarts],bodyActive:[...physical.lowerLegBallContacts,...(physical.headBallContacts??[]),...(physical.aerialControlContacts??[]),...handContacts],
      ...(nativeAerialEnabled?{headStarts:physical.headBallStarts,headActive:physical.headBallContacts,aerialControlStarts:physical.aerialControlStarts,aerialControlActive:physical.aerialControlContacts}:{}),
      otherSurfaceContact:physical.lowerLegBallContacts.length>0||handContacts.length>0||hands.some(k=>k.distribution?.tick===tick||k.boundedRelease?.tick===tick),exclusiveShoeStart:hasExclusiveNativeShoeStart(shoe,shoe.started[0]),
      nativeCarryContactEvents:carryContactObserver?.snapshot()??[],nativePairedFeet:shoe.nativePairedFeet,
      action:actionExecutor?.actionSnapshot()??null,
      ...(labRuntimeDeliveryEvidence.reception?{reception:actionExecutor?.latestReceptionSnapshot()??null}:{}),
      shoulderPlans:[...Object.values(playerFrame.nativeShoulders??{}),
       ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&playerFrame.duelShoulder?[playerFrame.duelShoulder]:[])],torsoPairs:physical.nativeOpposingTorsoPairs,bodies:physical.bodies,beforeBallVelocity:preStepBall.velocity,afterSolverVelocity:collectiveSolverVelocity,keeperStates:hands,attackPolarity:nativeAttackPolarity});
    }
    if(duelTransition){
     const shoe=shoeBridge.snapshot(),physical=smallBodyGuard.snapshot();
     duelTransition.observe({tick,starts:shoe.started,active:shoe.active,bodyStarts:physical.lowerLegBallStarts,
      bodyActive:physical.lowerLegBallContacts,exclusiveShoeStart:hasExclusiveNativeShoeStart(shoe,shoe.started[0]),action:actionExecutor?.actionSnapshot()??null,
      ball:{position:body.translation(),velocity:body.linvel()},players:playerFrame.players,
      shoulderPlan:playerFrame.duelShoulder??(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?Object.values(playerFrame.nativeShoulders??{})[0]??null:null),torsoPairs:physical.nativeOpposingTorsoPairs,bodies:physical.bodies});
    }
    if(labKeeperSingleShotPhase==='pending'){
     const shot=actionExecutor?.actionSnapshot();
     if(shot?.tick===tick&&shot.action==='shot'&&shot.playerId===labRuntimeContext.keeperSingleShotActorId&&
       shot.appliedByRapier===true&&shot.actualPhysicsImpulseApplied===true)keeperSingleShotTick=tick;
    }
    if(labCurledShotFlight){
     if(shoeBridge.snapshot().started.length)curledShotFlight=false;
     const shot=actionExecutor.actionSnapshot();
     if(shot?.labShotCalibration?.profile==='curled'&&shot.labShotSpin?.nativeContactOnly)curledShotFlight=true;
    }
    if(restarting){
     const placement=nativeRestartPending,at=placement.spot,id=placement.takerId;
     const foot=shoeBridge.snapshot(),solver=shoeBridge.solver(),p=body.translation();
     const restartBody=smallBodyGuard.snapshot();
     const otherBody=restartBody.lowerLegBallContacts.length>0||(restartBody.headBallContacts?.length??0)>0||(restartBody.aerialControlContacts?.length??0)>0||keeperSnapshots().some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick);
     const exclusive=nativeGroundRestartContactReady({mask:restartMask,kind:placement.kind,tick,takerId:id,foot,solver,exclusive:hasExclusiveNativeShoeStart(foot,id),otherBody});
     if(!nativeRestartAllowed(restartMask,placement.kind))throw new TypeError('Native restart not permitted');
     if(placement.kind==='throw-in'){
      // The hands are the exclusive source of a throw. Include every
      // other active native surface, not just the lower-leg subset.
      const competing=[...restartBody.lowerLegBallContacts,...(restartBody.headBallContacts??[]),...(restartBody.aerialControlContacts??[]),
       ...keeperSnapshots().filter(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick).map(k=>k.keeperId)];
      const take=nativeThrowHands.observe(tick,foot,competing);
      if(take){
       nativeRestartTake=Object.freeze({...take,ball:snapshot().ball});
       nativeRestartPending=null;
       nativeThrowHands.dispose();nativeThrowHands=null;
      }else if(!nativeThrowHands.snapshot().active){
       body.setTranslation(at,true);body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
       body.resetForces(true);body.resetTorques(true);
      }
     }else if(exclusive&&!otherBody&&Math.hypot(p.x-at.x,p.y-at.y)<=0.65&&Math.abs(p.z-BALL_RADIUS)<=0.35&&
       (placement.periodRestart!=='second-half'||playerFrame.nativeHalfFormationPhase==='ready'&&nativeHalfFormationReady(playerFrame.players))&&
       (placement.periodRestart!=='opening'||nativeOpeningFormationReady(playerFrame.players))){
      const impulse=planNativeGroundRestartImpulse({mask:restartMask,kind:placement.kind,team:placement.assignedTeam,spot:at,attackPolarity:nativeAttackPolarity});
      if(!impulse)throw new TypeError('Native restart impulse not permitted');
      body.applyImpulse(impulse,true);
      nativeRestartTake=Object.freeze({tick,type:placement.kind,team:placement.assignedTeam,actorId:id,
       sourceEventTick:placement.sourceEventTick,impulseNs:impulse,singleOriginalRapierBall:true,
       ...(placement.periodRestart?{periodRestart:placement.periodRestart,playedTicks:nativePlayedTicks,attackPolarity:nativeAttackPolarity,formationReady:true}:{}),
       sameOriginalRapierWorld:true,physicalImpulseApplied:true,originalNativeShoeStart:true,
       currentRapierContactManifold:true,provisionalHandReleaseWithoutHandCollider:false,
       officialMatchAction:false,officialPossession:false,officialMatchResult:null,ball:snapshot().ball});
      if(placement.periodRestart==='opening')nativeOpeningTake=nativeRestartTake;
      if(placement.periodRestart==='second-half')nativeHalfTake=nativeRestartTake;
      nativeRestartPending=null;
     }else{
      // An accidental dead-ball displacement is NOT a live kick. Retain
      // the same dynamic ball at its referee-issued spot until a valid START.
      body.setTranslation(at,true);body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
      body.resetForces(true);body.resetTorques(true);
     }
    }
    const result=snapshot();
    if(nativeMatchReferee){
     nativeMatchFrame=playerFrame;
     const raw=actionExecutor.actionSnapshot(),hands=keeperSnapshots();
     nativeMatchReferee.observe({physics:result,playerFrame,foot:shoeBridge.snapshot(),
      solver:shoeBridge.solver(),action:raw?.tick===tick?raw:null,
      ...nativeRefereeKeeperEvidence(hands),bodyEvidence:smallBodyGuard.snapshot(),
      ...(nativeAerialEnabled?{aerialEvidence:smallBodyGuard.snapshot().aerial,
       aerialConflict:smallBodyGuard.snapshot().lowerLegBallContacts.length>0||keeperSnapshots().some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick)}:{})});
     if(nativeRestartTake?.tick===tick&&nativeRestartTake.type==='throw-in')
      nativeMatchReferee.recordNativeThrowIn(nativeRestartTake);
    }
    // Record once at the common completed native step, after executor,
    // carry, receiving and keeper observations. No LAB projection or ball writes.
    const recorderBody=smallBodyGuard?.snapshot()??null;
    const recorderTorsoPairs=restarting?[]:recorderBody?.nativeOpposingTorsoPairs??[];
    // Use the same native manifold classifier in isolated and collective
    // sessions, not their success/recovery counters or scenario UI labels.
    const recorderShoulders=[];
    if(recorderTorsoPairs.length&&nativeDefensiveInterventionAllowed(nativeFundamentals,'shoulder-challenge')){
     const plans=[...Object.values(playerFrame?.nativeShoulders??{}),playerFrame?.duelShoulder].filter(Boolean);
     for(const plan of plans){
      const impact=observeNativeShoulderChallenge({tick,plan,players:playerFrame.players,ball:body.translation(),torsoPairs:recorderTorsoPairs,bodies:recorderBody.bodies});
      if(impact)recorderShoulders.push(impact);
     }
    }
    // Independent read-only shot provenance; never use the LAB's outcome
    // counter. Any intervening native player contact ends the witness.
    const recorderFoot=shoeBridge?.snapshot()??null,recorderAction=actionExecutor?.actionSnapshot()??null;
    const recorderHands=keeperSnapshots();
    const blockStarts=recorderFoot?.started??[],blockLegs=recorderBody?.lowerLegBallStarts??[];
    const blockActive=recorderFoot?.active??[],blockActiveLegs=recorderBody?.lowerLegBallContacts??[];
    const otherSurface=!!(recorderBody?.headBallContacts?.length||recorderBody?.aerialControlContacts?.length||recorderHands.some(k=>k.contact||k.contactStarted||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick));
    let blockObservation=null;
    if(recorderShot&&!restarting&&!otherSurface&&nativeDefensiveInterventionAllowed(nativeFundamentals,'block')&&
       blockStarts.length+blockLegs.length===1&&blockActive.length+blockActiveLegs.length===1&&
       preStepBall&&Math.hypot(preStepBall.velocity.x,preStepBall.velocity.y,preStepBall.velocity.z)>=0.6&&preStepBall.velocity.x*attackDirection(recorderShot.team,nativeAttackPolarity)>0.25){
     const actor=blockStarts[0]??blockLegs[0];
     const decision=playerFrame?.smallSidedMovementDecisions?.find(d=>d.id===actor&&d.tick===tick&&d.kind==='block-shot'&&d.originalCanonicalMover===true&&d.readOnly===true);
     const deliberate=nativeDeliberateBlockWitness(decision,blockWitnessMode,playerFrame,actor);
     if(deliberate&&(blockLegs.length?blockActiveLegs[0]===actor:blockActive[0]===actor&&hasExclusiveNativeShoeStart(recorderFoot,actor))){
      const observed=observeNativeShotBlock({tick,delivery:recorderShot,players:playerFrame.players,starts:blockStarts,bodyStarts:blockLegs,before:preStepBall.velocity,after:postSolverVelocity,attackPolarity:nativeAttackPolarity});
      if(observed)blockObservation=Object.freeze({...observed,shotActorId:recorderShot.playerId});
     }
    }
    if(recorderShot&&(restarting||otherSurface||tick-recorderShot.tick>180||blockStarts.length||blockLegs.length||[...blockActive,...blockActiveLegs].some(id=>id!==recorderShot.playerId)))recorderShot=null;
    if(recorderAction?.tick===tick&&recorderAction.appliedByRapier===true&&recorderAction.actualPhysicsImpulseApplied===true){
     recorderShot=!restarting&&recorderAction.action==='shot'&&['home','away'].includes(recorderAction.team)?Object.freeze({kind:'shot',tick,playerId:recorderAction.playerId,team:recorderAction.team}):null;
    }
    const shieldGeometry=[];
    // Record actual post-step shielding geometry only for a current
    // canonical carrier decision, never from fixture or UI labels.
    if(!restarting&&!otherSurface&&playerFrame&&recorderBody&&labRuntimeContext.shieldParticipantIds!==null){
     const participants=playerFrame.players.filter(p=>labRuntimeContext.shieldParticipantIds.includes(p.id));
     const at=body.translation();
     for(const d of playerFrame.smallSidedMovementDecisions??[]){
      if(d.tick!==tick||d.kind!=='carry-ball'||d.originalCanonicalMover!==true||d.readOnly!==true)continue;
      const actor=participants.find(p=>p.id===d.id);if(!actor)continue;
      for(const opponent of participants)if(opponent.team!==actor.team&&observeDribbleShield(actor,opponent,at))shieldGeometry.push({actorId:actor.id,opponentId:opponent.id});
     }
    }
    canonicalActionRecorder.observe({tick,foot:recorderFoot,blockObservation,shieldGeometry,restarting,
     body:recorderBody,action:actionExecutor?.actionSnapshot()??null,
     shoulderObservations:recorderShoulders,torsoPairs:recorderTorsoPairs,
     carryEvents:carryContactObserver?.snapshot()??[],reception:actionExecutor?.latestReceptionSnapshot()??null,
     keepers:keeperSnapshots(),decisions:playerFrame?.smallSidedMovementDecisions??[],
     restartTake:nativeRestartTake});
    return result;
  }
  // B05b: one original native Rapier shoe START, one outbound physical
  // impulse on the same ball. This is a DEV research action, not a match
  // authority or a manufactured contact/proxy.
  function attemptB05bNativeOutboundKick(frame){
    if(disposed||!b05bSource||basicRestartTick>=0||
       frame?.tick!==tick||tick<1||
       !Array.isArray(frame?.players)||frame.players.length!==22)
      throw new TypeError('B05b exclusive original outbound kick scene required');
    if(b05bOutboundAction)return null;
    const contact=shoeBridge.snapshot(),solver=shoeBridge.solver();
    const sourceId=b05bSource.sourceId;
    if(contact.tick!==tick||solver?.tick!==tick)
      throw new TypeError('B05b requires original same-tick native shoe queue');
    if(contact.started.length!==1||contact.active.length!==1||
       contact.started[0]!==sourceId||contact.active[0]!==sourceId)
      return null;
    if(!solver.pairs.some(pair=>pair.id===sourceId&&
      pair.beganThisTick&&pair.collisionActive&&
      pair.manifolds.some(m=>m.geometricContacts>0))||
       frame.players.some((p,i)=>p.id!==INITIAL_PLAYERS[i].id||
        p.team!==INITIAL_PLAYERS[i].team||
        p.role!==INITIAL_PLAYERS[i].role||
        ![p.x,p.y,p.vx,p.vy].every(Number.isFinite)))
      throw new TypeError('B05b rejects non-native or unauthenticated last shoe START');
    const pos=body.translation();
    if(Math.hypot(pos.x-scenario.x,pos.y-scenario.y)>1.5||
       Math.abs(pos.z-BALL_RADIUS)>0.25)
      throw new TypeError('B05b source no longer on original in-field ball');
    const d=diagnosticBasicRestartAttackSide==='home'?1:-1;
    const impulse=diagnosticBasicRestartSource==='throw-in'?
     {x:0,y:4.0*d,z:0.06}:{x:4.0*d,y:0,z:0.06};
    body.applyImpulse(impulse,true);
    b05bOutboundAction=Object.freeze({
     tick,actorId:sourceId,team:b05bSource.lastTeam,
     sameWorldRapierBall:true,genuineExclusiveNativeShoeStart:true,
     nativeSolverGeometricContact:true,
     impulseNs:Object.freeze(impulse),
     appliedByOriginalRapierBody:true,
     officialMatchAction:false,officialPossession:false
    });
    return b05bOutboundAction;
  }
  // The same existing Rapier ball is placed for a lawful DEAD-BALL restart.
  // This is never a football kick, native shoe START or field-player teleport.
  // Only an exact-tick referee ticket describing the ACTUAL fully-out ball
  // unlocks this explicitly DEV-only operation.
  function applyBasicRestartAtBoundary(event){
    const native=!!nativeMatchReferee;
    // Match the existing bounded native terminal live gate. An original
    // boundary ticket cannot reopen a completed diagnostic session.
    // Official final-tick precedence and added time remain ME02-A3.
    if(diagnosticPeriodAuthority&&(diagnosticPeriodAuthority().blocked||diagnosticPeriodAuthority().state.phase!=='period-active'||diagnosticFinalEnd))
      throw new Error('A3 diagnostic restart gate closed');
    if(!diagnosticPeriodAuthority&&!disposed&&native&&diagnosticNativeHalfTicks!==null&&nativePlayedTicks>=2*diagnosticNativeHalfTicks)
      throw new Error('Native regulation restart placement closed at full-time');
    if(disposed||(!diagnosticBasicRestartEnabled&&!native)||
       (native&&(nativeRestartPending!==null||nativeMatchReferee.snapshot().lastEvent!==event||
        nativeMatchReferee.snapshot().restartApplied||tick<=basicRestartTick))||
       !event||event.tick!==tick||(!native&&basicRestartTick>=0)||
       event.originalRapierSource!==true||
       event.crossing?.fullBallCrossed!==true||
       event.crossing?.source!=='real-consecutive-rapier-centres'||
       !event.restart?.ready||event.restart.sameBallRapierRestart!==true||
       !['home','away'].includes(event.restart.team)||
       !['goal','goal-line','touchline'].includes(event.kind)||
       event.crossing.edge!==event.kind||
       !nativeRestartAllowed(restartMask,event.restart.type))
      throw new TypeError('B05 needs an original exact-tick verified full-ball exit and ready restart');
    const p=body.translation(),at=event.restart.spot;
    if(!at||![at.x,at.y,at.z].every(Number.isFinite)||
       Math.abs(at.z-BALL_RADIUS)>1e-8||
       ((event.kind==='touchline')!==(event.restart.type==='throw-in'))||
       (event.kind==='goal')!==(event.restart.type==='kickoff')||
       (event.kind==='goal-line'&&!['corner','goal-kick'].includes(event.restart.type))||
       (event.kind==='touchline'&&
        (Math.abs(p.y)<34+BALL_RADIUS-1e-6||
         Math.abs(Math.abs(at.y)-(34-BALL_RADIUS))>1e-6))||
       (event.kind!=='touchline'&&
        (Math.abs(p.x)<52.5+BALL_RADIUS-1e-6||
         (event.kind==='goal'&&(
          at.x!==0||at.y!==0))||
         (event.kind==='goal-line'&&event.restart.type==='corner'&&
          (Math.abs(at.x)>52.5-BALL_RADIUS+1e-6||
           Math.abs(at.y)>34-BALL_RADIUS+1e-6||
           Math.hypot(52.5-Math.abs(at.x),34-Math.abs(at.y))>1+1e-6))||
         (event.kind==='goal-line'&&event.restart.type==='goal-kick'&&
          (Math.abs(Math.abs(at.x)-47)>1e-6||
           Math.abs(Math.abs(at.y)-5.5)>1e-6)))))
      throw new TypeError('B05 restart spot must be in original pitch geometry after true exit');
    if(b05bSource&&(
      !b05bOutboundAction||
      event.lastVerifiedTouch?.tick!==b05bOutboundAction.tick||
      event.lastVerifiedTouch?.playerId!==b05bSource.sourceId||
      event.lastVerifiedTouch?.team!==b05bSource.lastTeam||
      event.restart.type!==b05bSource.kind||
      event.restart.team!==b05bSource.restartTeam))
     throw new TypeError('B05b restart requires original same-shoe outbound action and goal-line outcome');
    if(native)clearNativeDeadBallState();
    body.setTranslation(at,true);
    body.setLinvel({x:0,y:0,z:0},true);
    body.setAngvel({x:0,y:0,z:0},true);
    body.resetForces(true);
    body.resetTorques(true);
    basicRestartTick=tick;
    b05bRestartTicket=b05bSource?event.restart:null;
    const taker=native?event.restart.type==='kickoff'?nativeMatchFrame.players.find(p=>p.id===event.restart.team+'-10'):
     nativeMatchFrame.players.filter(p=>p.team===event.restart.team&&p.role!=='goalkeeper').sort((p,q)=>
      Math.hypot(p.x-at.x,p.y-at.y)-Math.hypot(q.x-at.x,q.y-at.y)||p.id.localeCompare(q.id))[0]:null;
    const placement=Object.freeze({tick,kind:event.restart.type,
     assignedTeam:event.restart.team,
     originalRapierBallRepositioned:true,
     realShoeContact:false,officialMatchResult:null,
     ball:snapshot().ball,sourceEventTick:event.tick,
     ...(native?{sameOriginalRapierWorld:true,playerTeleports:false,deadBallPlacementOnly:true,takerId:taker.id,spot:at}: {})});
    if(native){
     nativeMatchReferee.acknowledgeRestart(event.restart);
     nativeRestartPending=placement;nativeRestartTake=null;
     if(placement.kind==='throw-in')nativeThrowHands=createNativeThrowInHands(RAPIER,world,ballCollider,body,placement,taker);
    }
    return placement;
  }
  function clearNativeDeadBallState(){
   for(const controller of keeperDives)controller.clearForDeadBall(tick);
   collectiveObserver.clearForDeadBall(tick);
   actionExecutor.clearForDeadBall(tick);
   carryContactObserver?.clear();
   curledShotFlight=false;
  }
  // Original tick-zero centre placement; the common physical executor
  // owns approach and take. There is no prior live state to clear at tick zero.
  function placeNativeOpening(){
   if(disposed||!diagnosticNativeOpeningRequired||!nativeRestartAllowed(restartMask,'kickoff')||
      tick!==0||nativePlayedTicks!==0||nativeOpeningPlacement||nativeRestartPending||
      nativeAttackPolarity!==1||nativeMatchReferee.snapshot().lastEvent)
    throw new TypeError('Native opening placement requires original tick zero');
   const at=Object.freeze({x:0,y:0,z:BALL_RADIUS});
   body.setTranslation(at,true);body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
   body.resetForces(true);body.resetTorques(true);
   const placement=Object.freeze({tick,kind:'kickoff',periodRestart:'opening',playedTicks:0,
    assignedTeam:'home',takerId:'home-10',spot:at,sourceEventTick:null,attackPolarity:1,
    originalRapierBallRepositioned:true,realShoeContact:false,officialMatchResult:null,
    sameOriginalRapierWorld:true,playerTeleports:false,deadBallPlacementOnly:true,ball:snapshot().ball});
   nativeMatchReferee.clearTouchForOpening(tick,placement.ball.position);
   nativeRestartPending=placement;nativeRestartTake=null;nativeOpeningPlacement=placement;
   return placement;
  }
  // A3 shared end receipt is accepted only from the enclosing private
  // session after original physics and B06 observations have been checked.
  function recordDiagnosticPeriodEnd(receipt,{validateOnly=false}={}){
   if(disposed||!diagnosticPeriodAuthority||diagnosticFinalEnd||!nativeOpeningTake)
    throw new TypeError('A3 native end gate unavailable');
   const referee=nativeMatchReferee.snapshot(),event=referee.lastEvent;
   const index=nativeHalfTake?1:0;
   requireDiagnosticEndReceipt(diagnosticPeriodAuthority,receipt,tick,nativePlayedTicks,index,event);
   const cancelled=receipt.boundaryEvent;
   const pending=event&&!referee.restartApplied&&referee.periodEndCancelledEventTick!==event.tick||nativeRestartPending!==null;
   if((index===0&&diagnosticFirstEnd)||index===1&&!diagnosticFirstEnd||
      Boolean(cancelled)!==Boolean(pending)||cancelled&&(cancelled.restart.type==='penalty'||
      nativeRestartPending?.periodRestart||nativeRestartPending&&nativeRestartPending.sourceEventTick!==cancelled.tick))
    throw new TypeError('A3 native end receipt does not match pending ordinary restart');
   if(cancelled)nativeMatchReferee.cancelForDiagnosticPeriodEnd(receipt,tick,{validateOnly:true});
   if(validateOnly)return receipt;
   if(cancelled){
    nativeMatchReferee.cancelForDiagnosticPeriodEnd(receipt,tick);
    if(nativeThrowHands){nativeThrowHands.dispose();nativeThrowHands=null;}
    nativeRestartPending=null;
   }
   if(index===0)diagnosticFirstEnd=receipt;else diagnosticFinalEnd=receipt;
   return receipt;
  }
  // Exact physical half boundary, not a fabricated B05 goal/out event.
  // Reuse the identical native kickoff approach/take path; switch the
  // orientation once at the cleared dead-ball period boundary.
  function placeNativeSecondHalf(){
   const a=diagnosticPeriodAuthority?.();
   const referee=nativeMatchReferee?.snapshot();
   if(disposed||!nativeRestartAllowed(restartMask,'kickoff')||diagnosticNativeHalfTicks===null||
      (a?(!diagnosticFirstEnd||a.endReceipt!==diagnosticFirstEnd||a.blocked||a.state.phase!=='awaiting-period'||diagnosticFirstEnd.playedTicks!==nativePlayedTicks):nativePlayedTicks!==diagnosticNativeHalfTicks)||
      nativeRestartPending||nativeHalfPlacement||!nativeMatchFrame||diagnosticNativeOpeningRequired&&!nativeOpeningTake||
      referee?.lastEvent&&!referee.restartApplied&&referee.periodEndCancelledEventTick!==referee.lastEvent.tick)
    throw new TypeError('Native second-half placement requires exact completed first half and no outstanding restart');
   clearNativeDeadBallState();
   const at=Object.freeze({x:0,y:0,z:BALL_RADIUS});
   body.setTranslation(at,true);body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
   body.resetForces(true);body.resetTorques(true);
   const placement=Object.freeze({tick,kind:'kickoff',periodRestart:'second-half',playedTicks:nativePlayedTicks,
    assignedTeam:'away',takerId:'away-10',spot:at,sourceEventTick:null,attackPolarity:-1,
    originalRapierBallRepositioned:true,realShoeContact:false,officialMatchResult:null,
    sameOriginalRapierWorld:true,playerTeleports:false,deadBallPlacementOnly:true,ball:snapshot().ball});
   nativeMatchReferee.clearTouchForPeriod(tick,-1,placement.ball.position);
   nativeAttackPolarity=-1;
   nativeRestartPending=placement;nativeRestartTake=null;nativeHalfPlacement=placement;
   return placement;
  }
  // B05b set piece: corner/goal kick MUST have an independent native
  // restart-taker shoe START and live same-tick Rapier manifold.
  // A throw-in has no hand colliders yet: a player-proximity-gated
  // DEV-only *provisional hand-release impulse*, never a certified throw.
  function attemptB05bOriginalSetPiece(frame,ticket){
    if(disposed||!b05bSource||!b05bOutboundAction||
       b05bRestartTicket===null||ticket!==b05bRestartTicket||
       ticket.type!==b05bSource.kind||!nativeRestartAllowed(restartMask,ticket.type)||
       frame?.tick!==tick||tick<=basicRestartTick||
       !Array.isArray(frame.players)||frame.players.length!==22)
      throw new TypeError('B05b set piece requires original prepared restart ticket');
    if(b05bTake)return null;
    const p=frame.players.find(q=>q.id===b05bSource.takerId);
    if(!p||p.team!==ticket.team||
       frame.players.some((q,i)=>q.id!==INITIAL_PLAYERS[i].id||
        q.team!==INITIAL_PLAYERS[i].team||
        q.role!==INITIAL_PLAYERS[i].role||
        ![q.x,q.y,q.vx,q.vy].every(Number.isFinite)))
      throw new TypeError('B05b set-piece taker must be the original current player');
    const at=ticket.spot,position=body.translation();
    if(Math.hypot(position.x-at.x,position.y-at.y)>0.65||
       Math.abs(position.z-BALL_RADIUS)>0.35)
      return null;
    const contact=shoeBridge.snapshot(),solver=shoeBridge.solver();
    if(contact.tick!==tick||solver?.tick!==tick)
      throw new TypeError('B05b set-piece requires original latest Rapier shoe step');
    const throwIn=ticket.type==='throw-in';
    const native=throwIn?hasExclusiveNativeShoeStart(contact,b05bSource.takerId)&&solver.pairs.some(pair=>pair.id===b05bSource.takerId&&pair.beganThisTick&&pair.collisionActive&&pair.manifolds.some(m=>m.geometricContacts>0)):
     nativeGroundRestartContactReady({mask:restartMask,kind:ticket.type,tick,takerId:b05bSource.takerId,foot:contact,solver,exclusive:hasExclusiveNativeShoeStart(contact,b05bSource.takerId)});
    if(!throwIn&&!native)return null;
    if(throwIn&&(
      contact.started.length!==0||
      Math.hypot(p.x-at.x,p.y-at.y)>2.2))
      return null;
    const d=diagnosticBasicRestartAttackSide==='home'?1:-1;
    const impulse=throwIn?
     {x:d*0.2,y:-d*1.8,z:0.55}:
     planNativeGroundRestartImpulse({mask:restartMask,kind:ticket.type,team:ticket.team,spot:at});
    if(!impulse)return null;
    if(throwIn){
     // Original ball is positioned at the approximate release height
     // only once. The human arm/hand itself is NOT simulated.
     body.setTranslation({x:at.x,y:at.y,z:1.8},true);
     body.setLinvel({x:0,y:0,z:0},true);
    }
    body.applyImpulse(impulse,true);
    b05bTake=Object.freeze({
     tick,actorId:b05bSource.takerId,team:b05bSource.restartTeam,
     type:ticket.type,impulseNs:Object.freeze(impulse),
     singleOriginalRapierBall:true,physicalImpulseApplied:true,
     originalNativeShoeStart:native,
     provisionalHandReleaseWithoutHandCollider:throwIn,
     legalThrowConfirmed:false,officialMatchAction:false,
     officialPossession:false,officialMatchResult:null,
     ball:snapshot().ball
    });
    return b05bTake;
  }
  function b06bOriginalOpeningKickoff(frame){
    if(disposed||!diagnosticB06bOpeningKickoffEnabled||
       tick!==1||b06bOpeningKickoff||frame?.tick!==tick||
       !Array.isArray(frame.players)||frame.players.length!==22||
       frame.players.some((p,i)=>p?.id!==INITIAL_PLAYERS[i].id||
        p.team!==INITIAL_PLAYERS[i].team||
        p.role!==INITIAL_PLAYERS[i].role||
        ![p.x,p.y,p.vx,p.vy].every(Number.isFinite)))
      throw new TypeError('B06b opening needs first original 22-player physics tick');
    const foot=shoeBridge.snapshot(),solver=shoeBridge.solver();
    if(foot.tick!==tick||solver?.tick!==tick)
      throw new TypeError('B06b opening requires same-tick Rapier shoe solver');
    if(foot.started.length!==1||foot.active.length!==1||
       foot.started[0]!=='home-10'||foot.active[0]!=='home-10')
      return null;
    if(!solver.pairs.some(p=>p.id==='home-10'&&p.beganThisTick&&
       p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)))
      throw new TypeError('B06b opening cannot infer an absent Rapier manifold');
    const pos=body.translation();
    if(Math.hypot(pos.x,pos.y)>0.65||Math.abs(pos.z-BALL_RADIUS)>0.3)
      throw new TypeError('B06b original opening ball must be at centre');
    const impulse=planNativeGroundRestartImpulse({mask:restartMask,kind:'kickoff',team:'home',spot:{x:0,y:0,z:BALL_RADIUS}});
    if(!impulse)return null;
    body.applyImpulse(impulse,true);
    b06bOpeningKickoff=Object.freeze({
      tick,team:'home',actorId:'home-10',
      genuineExclusiveOriginalShoeStart:true,
      currentRapierContactManifold:true,original22PlayerFrame:true,
      impulseNs:impulse,originalBallImpulseApplied:true,
      sameOriginalRapierWorld:true,
      officialMatchAction:false,officialPossession:false,officialMatchResult:null
    });
    return b06bOpeningKickoff;
  }
  // H2b1: a goal is observed by B05/B06 before this PRIVATE same-World
  // placement. The placement is NOT a shoe kick or a restart completion.
  function b06bOriginalPlaceGoalRestart(event,frame){
    const pos=body.translation();
    const scorer=event?.scoringTeam;
    const side=scorer==='home'?1:scorer==='away'?-1:0;
    const c=event?.crossing,at=event?.restart?.spot;
    if(disposed||!diagnosticB06bGoalRestartEnabled||
       b06bGoalPending||tick<=b06bGoalLastTick||
       frame?.tick!==tick||frame.players?.length!==22||
       frame.players.some((p,i)=>p?.id!==INITIAL_PLAYERS[i].id||
        p.team!==INITIAL_PLAYERS[i].team||
        ![p.x,p.y,p.vx,p.vy].every(Number.isFinite))||
       !event||event.tick!==tick||event.kind!=='goal'||
       event.originalRapierSource!==true||
       event.provisionalGoalScored!==true||
       event.officialResult!==false||
       side===0||event.restart?.type!=='kickoff'||
       event.restart?.team!==(side===1?'away':'home')||
       event.restart?.ready!==true||
       event.restart?.sameBallRapierRestart!==true||
       at?.x!==0||at?.y!==0||Math.abs(at?.z-BALL_RADIUS)>1e-8||
       c?.source!=='real-consecutive-rapier-centres'||
       c.fullBallCrossed!==true||c.goal!==true||
       c.edge!=='goal'||c.axis!=='x'||c.side!==side||
       Math.abs(c.intersection?.x-side*(52.5+BALL_RADIUS))>1e-6||
       Math.abs(c.intersection?.y)>7.32/2-BALL_RADIUS+1e-8||
       c.intersection?.z>BALL_RADIUS+2.44||
       side*pos.x<=52.5+BALL_RADIUS||Math.abs(pos.y)>7.32/2||
       pos.z>BALL_RADIUS+2.44)
      throw new TypeError('B06b refuses goal placement without real current full-ball B05 crossing');
    body.setTranslation({x:0,y:0,z:BALL_RADIUS},true);
    body.setLinvel({x:0,y:0,z:0},true);
    body.setAngvel({x:0,y:0,z:0},true);
    body.resetForces(true);body.resetTorques(true);
    b06bGoalLastTick=tick;
    const placement=Object.freeze({
      tick,kind:'kickoff',assignedTeam:event.restart.team,
      sourceEventTick:event.tick,originalRapierBallRepositioned:true,
      realShoeContact:false,officialMatchResult:null,ball:snapshot().ball
    });
    b06bGoalPending={event,placement};
    return placement;
  }
  function b06bOriginalTakeGoalRestart(frame,event){
    if(disposed||!diagnosticB06bGoalRestartEnabled||
       !b06bGoalPending||b06bGoalPending.event!==event||
       frame?.tick!==tick||tick<=b06bGoalPending.placement.tick||
       frame.players?.length!==22||
       frame.players.some((p,i)=>p?.id!==INITIAL_PLAYERS[i].id||
        p.team!==INITIAL_PLAYERS[i].team||
        ![p.x,p.y,p.vx,p.vy].every(Number.isFinite)))
     throw new TypeError('B06b goal kickoff requires currently pending source-proven goal');
    const team=event.restart.team,id=team+'-10';
    const foot=shoeBridge.snapshot(),solver=shoeBridge.solver();
    if(foot.tick!==tick||solver?.tick!==tick)
      throw new TypeError('B06b goal kick requires current native shoe solver');
    if(foot.started.length!==1||foot.active.length!==1||
       foot.started[0]!==id||foot.active[0]!==id)return null;
    if(!solver.pairs.some(p=>p.id===id&&p.beganThisTick&&
       p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)))
     throw new TypeError('B06b rejects goal kick without real shoe manifold');
    const pos=body.translation();
    if(Math.hypot(pos.x,pos.y)>0.65||Math.abs(pos.z-BALL_RADIUS)>0.3)
      throw new TypeError('B06b goal kick must act on original midfield ball');
    const impulse=planNativeGroundRestartImpulse({mask:restartMask,kind:'kickoff',team,spot:{x:0,y:0,z:BALL_RADIUS}});
    if(!impulse)return null;
    body.applyImpulse(impulse,true);
    b06bGoalPausedTicks+=tick-b06bGoalPending.placement.tick;
    const take=Object.freeze({
      tick,sourceEventTick:event.tick,team,actorId:id,
      genuineExclusiveOriginalShoeStart:true,
      currentRapierContactManifold:true,
      original22PlayerFrame:true,impulseNs:impulse,
      originalBallImpulseApplied:true,sameOriginalRapierWorld:true,
      officiallyAwardedPossession:false,officialMatchResult:null,
     ball:snapshot().ball
    });
    b06bGoalPending=null;
    return take;
  }
  function b06bOriginalHalftimePlacement(frame){
    if(disposed||diagnosticB06bHalftimeTick===null||
       tick!==diagnosticB06bHalftimeTick+b06bGoalPausedTicks||
       b06bHalftimePlacement||b06bGoalPending||
       !frame||frame.tick!==tick||
       !Array.isArray(frame.players)||frame.players.length!==22||
       frame.players.some((p,i)=>{
        const initial=INITIAL_PLAYERS[i];
        return p?.id!==initial.id||p.team!==initial.team||
         p.role!==initial.role||
         ![p.x,p.y,p.vx,p.vy].every(Number.isFinite);
       }))
     throw new TypeError('B06b halftime requires actual exact physical 60Hz tick and 22 canonical players');
    body.setTranslation({x:0,y:0,z:BALL_RADIUS},true);
    body.setLinvel({x:0,y:0,z:0},true);
    body.setAngvel({x:0,y:0,z:0},true);
    body.resetForces(true);
    body.resetTorques(true);
    b06bHalftimePlacement=Object.freeze({
     physicsTick:tick,phase:'half-time',restartTeam:'away',
     actualOriginalRapierBallPlaced:true,
     realShoesNotFabricated:true,playerTeleports:false,
     source:'private-original-world-native-60hz',
     matchAuthority:false,officialMatchResult:null,
     ball:snapshot().ball
    });
    return b06bHalftimePlacement;
  }
  function b06bOriginalSecondHalfKickoff(frame){
    if(disposed||diagnosticB06bHalftimeTick===null||
       !b06bHalftimePlacement||tick<=b06bHalftimePlacement.physicsTick||
       frame?.tick!==tick||!Array.isArray(frame.players)||
       frame.players.length!==22||
       frame.players.some((p,i)=>{
        const initial=INITIAL_PLAYERS[i];
        return p?.id!==initial.id||p.team!==initial.team||
         p.role!==initial.role||
         ![p.x,p.y,p.vx,p.vy].every(Number.isFinite);
       }))
     throw new TypeError('B06b kickoff requires genuine subsequent original Rapier player tick');
    if(b06bKickoff)return null;
    const foot=shoeBridge.snapshot(),solver=shoeBridge.solver();
    if(foot.tick!==tick||solver?.tick!==tick)
     throw new TypeError('B06b requires real same-tick original shoe solver');
    if(foot.started.length!==1||foot.active.length!==1||
       foot.started[0]!=='away-10'||foot.active[0]!=='away-10')
     return null;
    if(!solver.pairs.some(p=>p.id==='away-10'&&
      p.beganThisTick&&p.collisionActive&&
      p.manifolds.some(m=>m.geometricContacts>0)))
     throw new TypeError('B06b refuses source-free second-half contact');
    const pos=body.translation();
    if(Math.hypot(pos.x,pos.y)>0.65||Math.abs(pos.z-BALL_RADIUS)>0.3)
     throw new TypeError('B06b second-half kick requires the original centre-circle ball');
    const impulse=planNativeGroundRestartImpulse({mask:restartMask,kind:'kickoff',team:'away',spot:{x:0,y:0,z:BALL_RADIUS}});
    if(!impulse)return null;
    body.applyImpulse(impulse,true);
    b06bKickoff=Object.freeze({
     tick,firstHalfEndPhysicalTick:b06bHalftimePlacement.physicsTick,
     team:'away',actorId:'away-10',
     genuineExclusiveOriginalShoeStart:true,
     currentRapierContactManifold:true,
     original22PlayerFrame:true,
     impulseNs:impulse,originalBallImpulseApplied:true,
     sameRapierWorldAsFirstHalf:true,
     officialMatchAction:false,officialPossession:false,officialMatchResult:null
    });
    return b06bKickoff;
  }
  function dispose() {
    if (!disposed) {
      disposed = true;
      nativeThrowHands?.dispose();
      actionExecutor?.dispose();
      shoeBridge?.dispose();
      bodyBridge?.dispose();
      smallBodyGuard?.dispose();
      sharedContactQueue?.free();
      world.free();
    }
  }
  return Object.freeze({scenario, ballProperties, snapshot, angularVelocity, step, dispose,
    ...(canonicalPhysics?{canonicalFutureStateSnapshot:()=>{
     if(disposed)throw new Error('Engine has been disposed');
     // Exact same-build native serialization, not reconstructed kinematics.
     // Copy the WASM result; callers cannot mutate the actual world.
     return structuredClone({worldBytes:world.takeSnapshot().slice(),scenario,diagnosticOptions,
      diagnosticNativeHalfTicks,diagnosticNativeOpeningRequired,diagnosticPeriodAuthorityEnabled:diagnosticPeriodAuthority!==null,
      nativeFundamentals,aerialSurfaces,restartMask,groundSurfaceMode,contactMaterial,
      tick,keeperSingleShotTick,curledShotFlight,basicRestartTick,sharedCollisionEventsLastTick,sharedForceEventsLastTick,
      nativeRestartPending,nativeRestartTake,nativeMatchFrame,nativePlayedTicks,nativeOpeningPlacement,nativeOpeningTake,
      nativeHalfPlacement,nativeHalfTake,nativeAttackPolarity,diagnosticFirstEnd,diagnosticFinalEnd,
      b06bOpeningKickoff,b06bHalftimePlacement,b06bKickoff,b06bGoalPending,b06bGoalLastTick,b06bGoalPausedTicks,
      b05bOutboundAction,b05bTake,b05bRestartTicket,recorderShot,
      action:actionExecutor?.canonicalFutureStateSnapshot()??null,
      shoes:shoeBridge?.canonicalFutureStateSnapshot()??null,
      body:smallBodyGuard?.canonicalFutureStateSnapshot()??null,
      control:collectiveObserver?.canonicalFutureStateSnapshot()??null,
      duel:duelTransition?.canonicalFutureStateSnapshot()??null,
      keepers:keeperDives.map(keeper=>keeper.canonicalFutureStateSnapshot()),
      carry:carryContactObserver?.canonicalFutureStateSnapshot()??null,
      referee:nativeMatchReferee?.canonicalFutureStateSnapshot()??null,
      throwHands:nativeThrowHands?.canonicalFutureStateSnapshot()??null});
    }}:{}),
    ...(canonicalPhysics?{canonicalRecorderFutureStateSnapshot:()=>{
     if(disposed)throw new Error('Engine has been disposed');
     return canonicalActionRecorder.canonicalFutureStateSnapshot();
    }}:{}),
    canonicalActionJournalSnapshot:(asOfTick)=>{
     if(disposed)throw new Error('Engine has been disposed');
     return canonicalActionRecorder.snapshot(asOfTick);
    },
    canonicalActionJournalLatest:()=>{
     if(disposed)throw new Error('Engine has been disposed');
     return canonicalActionRecorder.latest();
    },
    ...(diagnosticNativeOpeningRequired?{placeNativeOpening}:{}),
    ...(diagnosticPeriodAuthority?{recordDiagnosticPeriodEnd}:{}),
    ...(diagnosticNativeHalfTicks!==null?{placeNativeSecondHalf,
      nativePlayedTicksSnapshot:()=>nativePlayedTicks,nativeAttackPolaritySnapshot:()=>nativeAttackPolarity}:{}),
    ...(diagnosticBasicRestartEnabled||nativeMatchReferee?{applyBasicRestartAtBoundary}:{}),
    ...(nativeMatchReferee?{nativeMatchRefereeSnapshot:()=>nativeMatchReferee.snapshot(),nativeRestartTakeSnapshot:()=>nativeRestartTake,nativeThrowHandsSnapshot:()=>nativeThrowHands?.snapshot()??null}:{}),
    ...(b05bSource?{attemptB05bNativeOutboundKick,attemptB05bOriginalSetPiece}:{}),
    ...(diagnosticB06bHalftimeTick!==null?{
     b06bOriginalHalftimePlacement,b06bOriginalSecondHalfKickoff,
     ...(diagnosticB06bOpeningKickoffEnabled?{b06bOriginalOpeningKickoff}:{}),
     ...(diagnosticB06bGoalRestartEnabled?{
      b06bOriginalPlaceGoalRestart,b06bOriginalTakeGoalRestart
     }:{})
    }:{}),
    ...(shoeBridge?{
      footContactSnapshot:()=>shoeBridge.snapshot(),
      nativeSoleBrakeObservation:(actorId)=>{
       if(disposed)throw new Error('Engine has been disposed');
       const shoe=shoeBridge.nativeSoleBrakeObservation(actorId);
       if(!shoe||!smallBodyGuard)return null;
       const physical=smallBodyGuard.snapshot(),foot=shoeBridge.snapshot();
       if(shoe.tick!==tick||physical.tick!==tick||foot.tick!==tick)return null;
       const bodyConflict=physical.lowerLegBallContacts.length>0||
        (physical.headBallContacts?.length??0)>0||(physical.aerialControlContacts?.length??0)>0;
       const otherContact=foot.active.some(id=>id!==actorId)||
        keeperDives.some(k=>k.snapshot().contact===true||k.snapshot().catchState?.active===true);
       // Original post-solver grass loss and real actions remain part of
       // the current ball sample. No additional loss model or impulse.
       return Object.freeze({...shoe,ball:snapshot().ball,bodyConflict,otherContact});
      },
      footContactTimelineSnapshot:()=>shoeBridge.timeline(),
      footContactSolverSnapshot:()=>shoeBridge.solver(),
      ...(carryContactObserver?{nativeCarryContactEventsSnapshot:()=>carryContactObserver.snapshot()}:{})
    }:{}),
    ...(sharedContactQueue?{
      sharedNativeContactSnapshot:()=>{
       if(disposed)throw new Error('Engine has been disposed');
       const foot=shoeBridge.snapshot(),physical=bodyBridge.snapshot();
       if(foot.tick!==tick||physical.tick!==tick)
        throw new Error('Only exact-tick shared Rapier contact evidence');
       return Object.freeze({
        tick,oneNativeRapierWorld:true,oneNativeEventQueue:true,
        nativeCollisionEventsLastTick:sharedCollisionEventsLastTick,
        nativeForceEventsLastTick:sharedForceEventsLastTick,
        genuineFootStarts:foot.started,
        genuineBodyStarts:physical.currentTickStarts,
        bodyActivePairs:physical.activePairs,
        officialMatchAction:false,officialTackle:false,
        officialPossession:false,officialResult:null
       });
      }
    }:{}),
    ...(bodyBridge?{
      nativePlayerBodySnapshot:()=>bodyBridge.snapshot(),
      ...((diagnosticResearchBodyEncounter||
           diagnosticUnstagedBodyFeedbackEnabled)?{
       acknowledgeNativePlayerResponse:frame=>
        bodyBridge.acknowledgeCanonicalResponse(frame)
      }:{})
    }:{}),
    ...(labRuntimeContext.crossGroundContactEnabled?{crossGroundContactSnapshot}:{}),
    ...(keeperDive?{keeperDiveSnapshot:()=>keeperDive.snapshot()}:{}),
    ...(keeperReceiptMode==='collective'?{nativeKeeperSnapshots:keeperSnapshots}:{}),
    ...(duelTransition?{duelTransitionSnapshot:()=>duelTransition.snapshot()}:{}),
    ...(diagnosticCollectiveActions&&collectiveObserver?{collectiveControlSnapshot:()=>collectiveObserver.snapshot()}:{}),
    ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&collectiveObserver?{nativeControlSnapshot:()=>collectiveObserver.snapshot()}:{}),
    ...(canonicalPhysics?{
      canonicalPhysicalTopologySnapshot:()=>{
       if(disposed)throw new Error('Engine has been disposed');
       return Object.freeze({profile:CANONICAL_PHYSICS_PROFILE.version,groundMode:groundSurfaceMode,
        ballMaterial:contactMaterial,shoeMaterial:shoeBridge?.contactMaterialProfile??null,
        shoeIds:shoeBridge?.physicalColliderIds??Object.freeze([]),
        shoeColliderCount:shoeBridge?.physicalShoeColliderCount??0,
        bodies:smallBodyGuard?.physicalTopologySnapshot()??Object.freeze([])});
      }
    }:{}),
    ...(labInitialContext.fixturePresent?{
      originalSmallSidedPhysicalShoeIds:()=>shoeBridge.physicalColliderIds,
      originalSmallSidedPhysicalShoeColliderCount:()=>shoeBridge.physicalShoeColliderCount,
      nativeContactMaterialSnapshot:()=>Object.freeze({historicalCarryPhysics,...contactMaterial,shoe:shoeBridge.contactMaterialProfile}),
      nativeFundamentalsSnapshot:()=>nativeFundamentals,
      nativeAerialSurfacesSnapshot:()=>aerialSurfaces,
      nativeRestartMaskSnapshot:()=>restartMask,
      ...(smallBodyGuard?{
        smallSidedBodyGuardSnapshot:()=>smallBodyGuard.snapshot(),
        ...(physicalBodyFeedbackEnabled?{
         acknowledgeSmallSidedBodyFeedback:frame=>
          smallBodyGuard.acknowledgeCanonicalResponse(frame)
        }:{})
       }:{})
    }:{}),
    ...(actionExecutor?{
      uniformAutonomousActionSnapshot:()=>actionExecutor.actionSnapshot(),
      groundLeadDeliverySnapshot:()=>actionExecutor.groundLeadDeliverySnapshot(),
      physicalRejectionAuditSnapshot:()=>actionExecutor.rejectionSnapshot(),
      researchReceivingCushionSnapshot:()=>actionExecutor.cushionSnapshot(),
      latestLabReceptionSnapshot:()=>actionExecutor.latestReceptionSnapshot(),
      researchReceiverChoiceSnapshot:()=>actionExecutor.receiverChoiceSnapshot(),
       researchReceiverTapSnapshot:()=>actionExecutor.receiverTapSnapshot()
    }:{}),
    reset: () => {
    dispose();
    return createEngine(RAPIER, scenario, diagnosticOptions);
  }});
}

export async function initializeRapier(moduleNamespace) {
  const rapier = moduleNamespace?.World ? moduleNamespace : moduleNamespace?.default;
  if (!rapier || typeof rapier.init !== 'function' || typeof rapier.World !== 'function')
    throw new TypeError('Unsupported Rapier module');
  await rapier.init();
  return rapier;
}
