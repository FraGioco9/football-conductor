import {createNativeCarryContactObserver} from './native-carry-contact-events.mjs';
import {createCanonicalActionRecorder} from './canonical-action-recorder.mjs';
import {observeNativeShotBlock} from './defensive-intervention-selection.mjs';
import {attackDirection,nativeHalfFormationReady,nativeOpeningFormationReady,periodKickoffTeam} from './match-directions.mjs';
import {createNativeRestartMask,nativeRestartAllowed,planNativeGroundRestartImpulse,planNativeAimedRestartImpulse,planNativeAimedThrowImpulse,nativeGroundRestartContactReady} from './native-restart-policy.mjs';
import {INDIRECT_FREE_KICK} from './rules-of-play.mjs';
import {chooseRestartDelivery,restartPositionsLawful,restartTakerBehindBall} from './restart-positions.mjs';
import {magnusLift} from './magnus.mjs';
import {createPrivateRapierFootContactBridge,hasExclusiveNativeShoeStart,usesNativePairedShoeBridge}
 from './rapier-foot-contact-bridge.mjs';
import {createPrivatePhysicalActionExecutor}
 from './private-physical-action-executor.mjs';
import {CANONICAL_BEHAVIOR_PROFILE,nativeKeeperSequenceInterrupted,nativeDefensiveInterventionAllowed,nativeKeeperCloseChallengeAllowed} from './native-fundamental-mask.mjs';
import {INITIAL_PLAYERS} from './player-movement.mjs';
import {lineUp} from './team-shape.mjs';
import {createBasicMatchRefereeB05,nativeRefereeKeeperEvidence} from './basic-match-referee-b05.mjs';
import {requireDiagnosticEndReceipt} from './period-clock-a3.mjs';
import {resolveLabFixture,resolveLabShotStart,bindLabFixtureRequest,labFixtureExclusiveSourceAllowed,resolveLabResearchAdmissionScope,resolveLabAdmissionScope,resolveLabPlayerObjectives,resolveLabPhysicalActionPolicy,resolveLabExecutorContext,resolveLabKeeperConstructionContext,resolveLabObserverConstructionContext,resolveLabBodyGuardConstructionContext,resolveLabShoeConstructionContext,resolveLabRuntimeContext,resolveLabInitialContext,labTackleProfileInvalid,resolveLabGroundDeliveryAdmission,resolveLabIsolatedExerciseAdmission,resolveLabBodyAdmission,resolveLabCollectiveAdmission,resolveLabPeriodAdmission,resolveLabShotAdmission,resolveLabCarryStagingAdmission,labLatestDynamicsInvalid,labFullFieldCollectiveInvalid,resolveLabGroundSurfaceMode,resolveLabKeeperReceiptMode,resolveLabBlockWitnessMode,resolveLabExecutorDeliveryContext,resolveLabRuntimeDeliveryEvidenceContext,resolveLabKeeperSingleShotPhase,labCurledShotFlightEnabled,labPhysicalActionAdmissionInvalid} from './small-sided-lab-scenarios.mjs';
import {createNativeBallControlObserver,createDribbleTransitionObserver,observeNativeShoulderChallenge,observeDribbleShield} from './isolated-dribble-touches.mjs';
import {createSmallSidedNativeBodyGuard,createNativeKeeperDive,createNativeThrowInHands}
 from './small-sided-native-body-guard.mjs';
import {nativeKeeperCompetingContact} from './small-sided-native-body-guard.mjs';
export const PHYSICS_VERSION = '@dimforge/rapier3d-deterministic-compat@0.21.0';
export const ENGINE_VERSION = 'me-01-physics-v4';
// Internal canonical modern physics identity. The validated scenario boundary
// supplies the same object for every modern exercise; no selectable coefficients.
export const CANONICAL_PHYSICS_PROFILE=Object.freeze({version:'canonical-native-physics-v1'});
export const FIXED_DT = 1 / 60;
export const BALL_RADIUS = 0.11;
// ME-PHYS-02: explicit match-ball mass and thin-shell rotational inertia proxy.
export const BALL_MASS_KG = 0.43;
export const BALL_INERTIA_KG_M2 = (2 / 3) * BALL_MASS_KG * BALL_RADIUS ** 2;
// ME-PHYS-07 candidate aerodynamic drag; diagnostic-only until owner approval.
export const AIR_DENSITY_KG_M3 = 1.225;
export const BALL_FRONTAL_AREA_M2 = Math.PI * BALL_RADIUS ** 2;
export const GROUND_RESTITUTION = 0.62; // candidate: measure LAB-05 rebound against FIFA turf reference.
export const BALL_RESTITUTION = 0.62;
export function nativeBallGroundContactProfile(){
 return Object.freeze({groundRestitution:GROUND_RESTITUTION,ballRestitution:BALL_RESTITUTION,groundFriction:0.65,ballFriction:0.45});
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
  diagnosticPlayerFootContactsEnabled = false,
  diagnosticAutonomousFixtureActionEnabled = false,
  diagnosticLatestLabDynamics = false,
  diagnosticGroundLeadEnabled = false,
  diagnosticGroundControlMode = 'legacy',
  diagnosticMovingGroundReceiver = false,
  diagnosticIsolatedShotProfile = 'power',
  diagnosticFirstTimeShot = false,
  diagnosticSmallSidedSituation = null,
  diagnosticSmallSidedSide = null,
  diagnosticSmallSidedVariantIndex = 0,
  diagnosticCarryRunwayStart = false,
  diagnosticBodyRelativeCarryStance = false,
  diagnosticSmallSidedBodyGuardEnabled = false,
  diagnosticCollectiveActions = false,
  diagnosticNativeHalfTicks = null,
  diagnosticNativeOpeningRequired = false,
  nativeOpeningTeam = 'home',
  nativeTeamFormations = null,
  diagnosticPeriodAuthority = null,
  diagnosticNativeAerialEnabled = false,
  diagnosticKeeperSingleShot = false,
  diagnosticDirectedDribble = false,
  diagnosticDuelTackleProfile = 'mixed',
   diagnosticSmallSidedBodyFeedbackEnabled = false,
  ...unknownOptions
} = {}) {
  // One engine: removed or misspelled options fail instead of being ignored.
  if(Object.keys(unknownOptions).length)
    throw new TypeError('Unknown engine option: '+Object.keys(unknownOptions).join(', '));
  if (!RAPIER || typeof RAPIER.World !== 'function') throw new TypeError('Rapier 3D required');
  if(canonicalPhysicalProfile!==null&&canonicalPhysicalProfile!==CANONICAL_PHYSICS_PROFILE)
   throw new TypeError('Original canonical physical profile required');
  const canonicalPhysics=canonicalPhysicalProfile===CANONICAL_PHYSICS_PROFILE;
  if(canonicalBehaviorProfile!==null&&(canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||
     !canonicalPhysics||diagnosticSmallSidedSituation===null||!diagnosticPlayerFootContactsEnabled||
     !diagnosticAutonomousFixtureActionEnabled||!diagnosticLatestLabDynamics||
     diagnosticGroundControlMode!=='legacy'))
   throw new TypeError('Original canonical behavior requires current physical participants without historical overrides');
  // Historical counterfactuals remain accessible through their original
  // explicit research adapters, never through the canonical modern profile.
  if(canonicalPhysics&&(
     diagnosticSmallSidedSituation===null&&(diagnosticAutonomousFixtureActionEnabled||
      diagnosticPlayerFootContactsEnabled||diagnosticSmallSidedBodyGuardEnabled||
      diagnosticSmallSidedBodyFeedbackEnabled)))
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
  const labCarryStagingAdmission=resolveLabCarryStagingAdmission({
     ordinary:labResearchAdmissionScope.ordinary,soloCarry:labResearchAdmissionScope.soloCarry,
     dribbleDuel:labResearchAdmissionScope.dribbleDuel},{
     side:diagnosticSmallSidedSide,runway:diagnosticCarryRunwayStart,stance:diagnosticBodyRelativeCarryStance,
     variant:diagnosticSmallSidedVariantIndex,collective:diagnosticCollectiveActions,
     guard:diagnosticSmallSidedBodyGuardEnabled,directed:diagnosticDirectedDribble,
     feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled});
  if(labCarryStagingAdmission.invalidPair)
   throw new TypeError('Small-sided situation and attacking side must be paired');
  if(labCarryStagingAdmission.invalidRunway)
   throw new TypeError('Pre-kickoff runway only for solo native/intent research');
  if(labCarryStagingAdmission.invalidStance)
   throw new TypeError('Body-relative stance requires current native Carry movement');
  if(labCarryStagingAdmission.invalidVariant)
   throw new TypeError('Small-sided variant requires a paired physical exercise');
  const labAdmissionScope=resolveLabAdmissionScope(diagnosticSmallSidedSituation,canonicalBehaviorProfile);
  const labBodyAdmission=resolveLabBodyAdmission({bodyGuardEligible:labAdmissionScope.bodyGuardEligible},{
     feedback:diagnosticSmallSidedBodyFeedbackEnabled,guard:diagnosticSmallSidedBodyGuardEnabled,
     feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,
     bodyColliders:false,sharedContact:false});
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
  if(!['home','away'].includes(nativeOpeningTeam)||nativeOpeningTeam!=='home'&&!diagnosticNativeOpeningRequired)
   throw new TypeError('Native opening team requires the original opening kickoff');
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
      feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled}))
    throw new TypeError('Small-sided exercise exclusively requires original Rapier feet and uniform AI');
  }
  if(labPhysicalActionAdmissionInvalid(diagnosticAutonomousFixtureActionEnabled,diagnosticPlayerFootContactsEnabled))
    throw new TypeError('Physical actions require explicit genuine shoe-source opt-in');
  // H2b2b1: only this coupled, private research option may reuse the
  // EXISTING original uniform 22-player shot selector during a mini match.
  // An unrelated SHOT LAB, ordinary engine, or 90-minute audit cannot opt in.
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
 // M13: only the same original 22-body/shoe queue, NO staged encounter
 // and NO football action authority. This is never enabled by default.
 if(nativeTeamFormations!==null&&diagnosticSmallSidedSituation!=='full-field-native')
  throw new TypeError('Team formations require the full field');
 const smallSided=resolveLabFixture(diagnosticSmallSidedSituation,
   diagnosticSmallSidedSide,INITIAL_PLAYERS,labFixtureRequest.options);
 // Locked carry exercises keep their experimental physical setup. Open
 // play uses the same ordinary ball and shoe physics for every fixture.
 const fixtureContext=resolveLabInitialContext(smallSided,{collective:diagnosticCollectiveActions});
 // Whole teams open in their own formation.
 const labInitialContext=nativeTeamFormations===null?fixtureContext:
  Object.freeze({...fixtureContext,stagedPlayers:lineUp(fixtureContext.stagedPlayers,nativeTeamFormations)});
 const isolatedCarry=labInitialContext.isolatedCarry;
 // Current worlds allocate bodies for all physically present participants.
 // Original exercise admission still validates the raw historical options.
 // A voluntary action mask cannot remove torso or lower-leg geometry.
 const canonicalBodyContacts=canonicalPhysics&&labInitialContext.fixturePresent;
 const physicalBodyGuardEnabled=canonicalBodyContacts||diagnosticSmallSidedBodyGuardEnabled;
 const physicalBodyFeedbackEnabled=canonicalBodyContacts||diagnosticSmallSidedBodyFeedbackEnabled;
 const contactMaterial=nativeBallGroundContactProfile();
 const pairedShoeBridge=usesNativePairedShoeBridge({activePlayerIds:labInitialContext.activePlayerIds});
 const stagedShoes=labInitialContext.fixturePresent?labInitialContext.stagedPlayers:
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
  const diagnosticOptions=Object.freeze({
    canonicalPhysicalProfile,
    diagnosticInitialRollFraction, canonicalBehaviorProfile,
    diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticLatestLabDynamics,diagnosticGroundLeadEnabled,diagnosticGroundControlMode,diagnosticMovingGroundReceiver,diagnosticIsolatedShotProfile,diagnosticFirstTimeShot,
    diagnosticSmallSidedSituation,diagnosticSmallSidedSide,
    diagnosticSmallSidedVariantIndex,diagnosticCarryRunwayStart,
    diagnosticSmallSidedBodyGuardEnabled,diagnosticCollectiveActions,diagnosticKeeperSingleShot,diagnosticDirectedDribble,
     diagnosticSmallSidedBodyFeedbackEnabled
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
  const shoeBridge=diagnosticPlayerFootContactsEnabled?
    createPrivateRapierFootContactBridge(RAPIER,world,ballCollider,stagedShoes,
     {
      ...(pairedShoeBridge?{nativeCarryStride:true,bodyRelativeCarryStance:diagnosticBodyRelativeCarryStance}:{}),
      ...resolveLabShoeConstructionContext(smallSided,{
       pairedShoeBridge,firstTimeShot:diagnosticFirstTimeShot,
       isolatedShotProfile:diagnosticIsolatedShotProfile}),
      ...(canonicalBodyContacts?{canonicalBodyContacts:true}:{}),
      ...(physicalBodyGuardEnabled?{
       isolatedPhysicalBodies:true
      }:{})}):null;
  // All 22 real body colliders remain isolated from ball, shoes and grass.
  // SE-04B.23: configuration translates the fixture, native contacts and
  // action execution still require their original independent physical gates.
  const playerObjectives=resolveLabPlayerObjectives(smallSided,{canonicalBehaviorProfile,
   collective:diagnosticCollectiveActions,duelTackleProfile:diagnosticDuelTackleProfile});
  const {nativeFundamentals,aerialSequence,aerialRestriction,aerialSurfaces,nativeAerialEnabled,keeperSequence}=resolveLabPhysicalActionPolicy(smallSided,{
   collective:diagnosticCollectiveActions,keeperSingleShot:diagnosticKeeperSingleShot,
   directedDribble:diagnosticDirectedDribble,duelTackleProfile:diagnosticDuelTackleProfile,commonRestrictedDuel,playerObjectives});
  const bodyGuardContext=resolveLabBodyGuardConstructionContext(smallSided,{
   bodyGuardEnabled:physicalBodyGuardEnabled});
  const smallBodyGuard=physicalBodyGuardEnabled?
   createSmallSidedNativeBodyGuard(RAPIER,world,ballCollider,
     stagedShoes,bodyGuardContext.activeIds,{
      feedbackEnabled:physicalBodyFeedbackEnabled,fullFieldNative:bodyGuardContext.fullFieldNative,aerialEnabled:nativeAerialEnabled,aerialSurface:aerialRestriction,allowedFundamentals:nativeFundamentals,
      canonicalBodyContacts
     }):null;
  // All physically enabled keepers use the original native glove and grip
  // controller. Isolated one-shot fixtures retain their additional challenge
  // constraint. Each keeper has separate dive state; own penalty-area grip
  // geometry excludes simultaneous legal holds by opposing keepers.
  // Only the private full-field native session exposes its own original
  // referee ticket; an externally assembled boundary object is not authority.
  const labRuntimeContext=resolveLabRuntimeContext(smallSided,{
   collective:diagnosticCollectiveActions,keeperSingleShot:diagnosticKeeperSingleShot});
  const {nativeKeeperActors,nativeOpenPlayIds:keeperOpenPlayIds}=resolveLabKeeperConstructionContext(
   smallSided,stagedShoes,{bodyGuardEnabled:!!smallBodyGuard,collective:diagnosticCollectiveActions||canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE});
  const keeperDives=nativeKeeperActors.map(p=>createNativeKeeperDive(RAPIER,world,ballCollider,p,body,
    {closeChallengeEnabled:diagnosticKeeperSingleShot,
     nativeOpenPlayIds:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?smallSided.activeIds:keeperOpenPlayIds,
     ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?
      {nativeCloseChallengeAllowed:nativeKeeperCloseChallengeAllowed(nativeFundamentals),
       offsideRule:labRuntimeContext.refereeEnabled}:{}),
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
  const actionExecutor=diagnosticAutonomousFixtureActionEnabled?
    createPrivatePhysicalActionExecutor({
      ballBody:body,shoeBridge,ballRadiusM:BALL_RADIUS,latestLabDynamics:diagnosticLatestLabDynamics,allowedFundamentals:nativeFundamentals,aerialSequence,playerObjectives,
      physicalBodyGuardEnabled,canonicalBodyContacts,
      canonicalBehaviorProfile,
      // #963: only the full pitch spreads players enough to need weighted passes.
      weightedGroundPasses:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&labRuntimeContext.refereeEnabled,
      canonicalGroundLeadDecelerationMps2:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?
       GRASS_ROLL_DECELERATION:null,
      ...resolveLabExecutorContext(smallSided,{
       keeperSingleShot:diagnosticKeeperSingleShot,autonomousCarry:false,
       isolatedCarry,collective:diagnosticCollectiveActions,directedDribble:diagnosticDirectedDribble,
       isolatedShotProfile:diagnosticIsolatedShotProfile,firstTimeShot:diagnosticFirstTimeShot,canonicalBehaviorProfile}),
      nativeActionPolicy:diagnosticCollectiveActions,
      ...resolveLabExecutorDeliveryContext({
       lead:diagnosticGroundLeadEnabled,deceleration:GRASS_ROLL_DECELERATION,
       control:diagnosticGroundControlMode})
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
  let tick = 0;
  let keeperSingleShotTick=null;
  let curledShotFlight=false;
  let disposed = false;
  let basicRestartTick = -1;
  const blockWitnessMode=resolveLabBlockWitnessMode(diagnosticCollectiveActions);
  const nativeMatchReferee=labRuntimeContext.refereeEnabled?createBasicMatchRefereeB05({allowedFundamentals:nativeFundamentals,diagnosticPeriodAuthority,
   sharedContactEvidence:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE,offsideRule:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE}):null;
  const restartMask=createNativeRestartMask({fullField:!!nativeMatchReferee,rulesOfPlay:!!nativeMatchReferee&&canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE,boundaryEnabled:false,boundaryType:null,kickoffEnabled:false});
  let nativeRestartPending=null,nativeRestartTake=null,nativeRestartTakerId=null,nativeMatchFrame=null,nativeThrowHands=null;
  let nativePlayedTicks=0,nativeOpeningPlacement=null,nativeOpeningTake=null,nativeHalfPlacement=null,nativeHalfTake=null,nativeAttackPolarity=1;
  let diagnosticFirstEnd=null,diagnosticFinalEnd=null;
  let b05bRestartTicket=null;
  function applyGrassRollingResistance() {
    // Rapier collider friction resists sliding but an already-rolling sphere can
    // retain constant speed. Apply a surface-only energy loss per fixed tick.
    const p = body.translation(), v = body.linvel();
    if (p.z > BALL_RADIUS + 0.02 || Math.abs(v.z) > 0.25 ||
        Math.abs(p.x) >= 52.5 - BALL_RADIUS || Math.abs(p.y) >= 34 - BALL_RADIUS)
      return; // Keep airborne motion (and off-pitch fall) unaffected.
    const speed = Math.hypot(v.x, v.y);
    if (!(speed > 0)) return;
    const remaining = Math.max(0, speed - GRASS_ROLL_DECELERATION * FIXED_DT);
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
    if(!shoeBridge&&playerFrame!==undefined)
      throw new TypeError('Canonical player frame requires explicit physics opt-in');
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
    if(smallBodyGuard)smallBodyGuard.prepare(playerFrame,tick+1,preStepBall,restarting);
    const handsBarred=nativeMatchReferee&&playerFrame?.players.length===22?nativeMatchReferee.handsBarredIds():null;
    for(const controller of keeperDives)controller.prepare(playerFrame,tick+1,preStepBall,actionExecutor?.actionSnapshot(),restarting,nativeAttackPolarity,handsBarred);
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
    }else if(labCurledShotFlight){
      body.resetForces(false);
      const position=body.translation(),v=body.linvel();
      if(position.z>BALL_RADIUS+0.02){
        const speed=Math.hypot(v.x,v.y,v.z);
        if(speed>0&&curledShotFlight){
          const lift=magnusLift(v,body.angvel(),{
            radiusM:BALL_RADIUS,densityKgM3:AIR_DENSITY_KG_M3,
            areaM2:BALL_FRONTAL_AREA_M2
          }).force;
          if(lift.x || lift.y || lift.z)body.addForce(lift,true);
        }
      }
    }
    if(shoeBridge){
      world.step(shoeBridge.eventQueue);
      shoeBridge.observe(tick+1,preStepBall,{
        position:body.translation(),velocity:body.linvel()
      });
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
      ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?{canonicalControl:collectiveObserver.snapshot(),offsideRule:nativeMatchReferee!==null}:{}),
      ...(nativeAerialEnabled?{aerialEvidence:smallBodyGuard.snapshot().aerial,
       aerialConflict:smallBodyGuard.snapshot().lowerLegBallContacts.length>0||hands.some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick)}:{}),
      priorNativeBall:preStepBall,
      ...(labRuntimeDeliveryEvidence.priorVelocity?{priorNativeBallVelocity:preStepBall.velocity}:{}),
      // The taker may not play the ball again until somebody else has.
      suppressOriginalAction:restarting||nativeRestartTakerId!==null&&shoeBridge.snapshot().started.includes(nativeRestartTakerId)||playerFrame.smallSidedMovementDecisions?.some(d=>d.soleBrakeTrial?.dispatched===true&&
        (canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||shoeBridge.snapshot().started.includes(d.id)))===true||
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
     // Nobody may play the ball while an opponent stands too close.
     const modernRestart=canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE;
     const lawful=!modernRestart||restartPositionsLawful({kind:placement.kind,team:placement.assignedTeam,takerId:id,spot:at,
      players:playerFrame.players,attackPolarity:nativeAttackPolarity});
     const delivery=modernRestart&&(lawful||placement.kind==='throw-in')?chooseRestartDelivery({placement,players:playerFrame.players,attackPolarity:nativeAttackPolarity}):null;
     if(placement.kind==='throw-in'){
      // The hands are the exclusive source of a throw. Include every
      // other active native surface, not just the lower-leg subset.
      const competing=[...restartBody.lowerLegBallContacts,...(restartBody.headBallContacts??[]),...(restartBody.aerialControlContacts??[]),
       ...keeperSnapshots().filter(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick).map(k=>k.keeperId),
       ...(lawful||nativeThrowHands.snapshot()?.active?[]:['opponent-too-close'])];
      const take=nativeThrowHands.observe(tick,foot,competing,delivery&&(release=>planNativeAimedThrowImpulse({...release,target:delivery.target})));
      if(take){
       nativeRestartTake=Object.freeze({...take,...(delivery?{delivery}:{}),ball:snapshot().ball});
       if(modernRestart)nativeRestartTakerId=id;
       nativeRestartPending=null;
       nativeThrowHands.dispose();nativeThrowHands=null;
      }else if(!nativeThrowHands.snapshot().active){
       body.setTranslation(at,true);body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
       body.resetForces(true);body.resetTorques(true);
      }
     }else if(lawful&&exclusive&&(!delivery||restartTakerBehindBall({taker:playerFrame.players.find(q=>q.id===id),ball:p,delivery}))&&!otherBody&&Math.hypot(p.x-at.x,p.y-at.y)<=0.65&&Math.abs(p.z-BALL_RADIUS)<=0.35&&
       (placement.periodRestart!=='second-half'||playerFrame.nativeHalfFormationPhase==='ready'&&nativeHalfFormationReady(playerFrame.players,placement.takerId))&&
       (placement.periodRestart!=='opening'||nativeOpeningFormationReady(playerFrame.players,placement.takerId))){
      const impulse=(delivery?planNativeAimedRestartImpulse({delivery,spot:p,velocity:body.linvel(),massKg:body.mass(),
       rollDecelerationMps2:GRASS_ROLL_DECELERATION}):null)??planNativeGroundRestartImpulse({mask:restartMask,kind:placement.kind,team:placement.assignedTeam,spot:at,attackPolarity:nativeAttackPolarity});
      if(!impulse)throw new TypeError('Native restart impulse not permitted');
      body.applyImpulse(impulse,true);
      nativeRestartTake=Object.freeze({tick,type:placement.kind,team:placement.assignedTeam,actorId:id,
       sourceEventTick:placement.sourceEventTick,impulseNs:impulse,...(delivery?{delivery}:{}),singleOriginalRapierBall:true,
       ...(placement.periodRestart?{periodRestart:placement.periodRestart,playedTicks:nativePlayedTicks,attackPolarity:nativeAttackPolarity,formationReady:true}:{}),
       sameOriginalRapierWorld:true,physicalImpulseApplied:true,originalNativeShoeStart:true,
       currentRapierContactManifold:true,provisionalHandReleaseWithoutHandCollider:false,
       officialMatchAction:false,officialPossession:false,officialMatchResult:null,ball:snapshot().ball});
      if(modernRestart)nativeRestartTakerId=id;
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
    // Any real contact by anybody else frees the taker to play on.
    if(nativeRestartTakerId!==null&&nativeRestartTake?.tick!==tick){
     const foot=shoeBridge.snapshot(),touched=smallBodyGuard.snapshot();
     if([...foot.started,...foot.active,...touched.lowerLegBallContacts,...(touched.headBallContacts??[]),...(touched.aerialControlContacts??[]),
       ...keeperSnapshots().filter(k=>k.contact||k.catchState?.active).map(k=>k.keeperId)].some(id=>id!==nativeRestartTakerId))nativeRestartTakerId=null;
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
     if(nativeRestartTake?.tick===tick&&canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE)nativeMatchReferee.recordRestartTake(nativeRestartTake);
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
     slides:[...Object.values(playerFrame?.nativeSlides??{}),playerFrame?.duelSlide].filter(Boolean),
     restartTake:nativeRestartTake});
    return result;
  }
  // The same existing Rapier ball is placed for a lawful DEAD-BALL restart.
  // This is never a football kick, native shoe START or field-player teleport.
  // Only an exact-tick referee ticket describing the ACTUAL fully-out ball
  // unlocks this explicitly DEV-only operation.
  function applyBasicRestartAtBoundary(event){
    const native=!!nativeMatchReferee,offence=event?.kind==='offence';
    // Match the existing bounded native terminal live gate. An original
    // boundary ticket cannot reopen a completed diagnostic session.
    // Official final-tick precedence and added time remain ME02-A3.
    if(diagnosticPeriodAuthority&&(diagnosticPeriodAuthority().blocked||diagnosticPeriodAuthority().state.phase!=='period-active'||diagnosticFinalEnd))
      throw new Error('A3 diagnostic restart gate closed');
    if(!diagnosticPeriodAuthority&&!disposed&&native&&diagnosticNativeHalfTicks!==null&&nativePlayedTicks>=2*diagnosticNativeHalfTicks)
      throw new Error('Native regulation restart placement closed at full-time');
    if(disposed||(!native)||
       (native&&(nativeRestartPending!==null||nativeMatchReferee.snapshot().lastEvent!==event||
        nativeMatchReferee.snapshot().restartApplied||tick<=basicRestartTick))||
       !event||event.tick!==tick||(!native&&basicRestartTick>=0)||
       event.originalRapierSource!==true||
       (offence?event.crossing!==null||event.offence?.playerId!==event.lastVerifiedTouch?.playerId||event.lastVerifiedTouch?.tick!==tick:
        event.crossing?.fullBallCrossed!==true||
        event.crossing?.source!=='real-consecutive-rapier-centres')||
       !event.restart?.ready||event.restart.sameBallRapierRestart!==true||
       !['home','away'].includes(event.restart.team)||
       !['goal','goal-line','touchline','offence'].includes(event.kind)||
       !offence&&event.crossing.edge!==(event.disallowedGoal?'goal':event.kind)||
       event.disallowedGoal&&event.kind!=='goal-line'||
       offence!==(event.restart.type===INDIRECT_FREE_KICK)||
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
       (offence&&(Math.abs(at.x)>=52.5||Math.abs(at.y)>=34))||
       (event.kind!=='touchline'&&!offence&&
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
    if(native)clearNativeDeadBallState();
    body.setTranslation(at,true);
    body.setLinvel({x:0,y:0,z:0},true);
    body.setAngvel({x:0,y:0,z:0},true);
    body.resetForces(true);
    body.resetTorques(true);
    basicRestartTick=tick;
    b05bRestartTicket=null;
    const taker=native?event.restart.type==='kickoff'?nativeMatchFrame.players.find(p=>p.id===event.restart.team+'-10'):
     canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&event.restart.type==='goal-kick'?nativeMatchFrame.players.find(p=>p.team===event.restart.team&&p.role==='goalkeeper'):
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
     nativeRestartPending=placement;nativeRestartTake=null;nativeRestartTakerId=null;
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
   const team=periodKickoffTeam(nativeOpeningTeam,'opening');
   const placement=Object.freeze({tick,kind:'kickoff',periodRestart:'opening',playedTicks:0,
    assignedTeam:team,takerId:team+'-10',spot:at,sourceEventTick:null,attackPolarity:1,
    originalRapierBallRepositioned:true,realShoeContact:false,officialMatchResult:null,
    sameOriginalRapierWorld:true,playerTeleports:false,deadBallPlacementOnly:true,ball:snapshot().ball});
   nativeMatchReferee.clearTouchForOpening(tick,placement.ball.position);
   nativeRestartPending=placement;nativeRestartTake=null;nativeRestartTakerId=null;nativeOpeningPlacement=placement;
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
   const team=periodKickoffTeam(nativeOpeningTeam,'second-half');
   const placement=Object.freeze({tick,kind:'kickoff',periodRestart:'second-half',playedTicks:nativePlayedTicks,
    assignedTeam:team,takerId:team+'-10',spot:at,sourceEventTick:null,attackPolarity:-1,
    originalRapierBallRepositioned:true,realShoeContact:false,officialMatchResult:null,
    sameOriginalRapierWorld:true,playerTeleports:false,deadBallPlacementOnly:true,ball:snapshot().ball});
   nativeMatchReferee.clearTouchForPeriod(tick,-1,placement.ball.position);
   nativeAttackPolarity=-1;
   nativeRestartPending=placement;nativeRestartTake=null;nativeRestartTakerId=null;nativeHalfPlacement=placement;
   return placement;
  }
  function dispose() {
    if (!disposed) {
      disposed = true;
      nativeThrowHands?.dispose();
      actionExecutor?.dispose();
      shoeBridge?.dispose();

      smallBodyGuard?.dispose();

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
      tick,keeperSingleShotTick,curledShotFlight,basicRestartTick,sharedCollisionEventsLastTick:0,sharedForceEventsLastTick:0,
      nativeRestartPending,nativeRestartTake,nativeRestartTakerId,nativeMatchFrame,nativePlayedTicks,nativeOpeningPlacement,nativeOpeningTake,
      nativeHalfPlacement,nativeHalfTake,nativeAttackPolarity,diagnosticFirstEnd,diagnosticFinalEnd,
      b06bOpeningKickoff:null,b06bHalftimePlacement:null,b06bKickoff:null,b06bGoalPending:null,b06bGoalLastTick:-1,b06bGoalPausedTicks:0,
      b05bOutboundAction:null,b05bTake:null,b05bRestartTicket,recorderShot,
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
    ...(nativeMatchReferee?{applyBasicRestartAtBoundary}:{}),
    ...(nativeMatchReferee?{nativeMatchRefereeSnapshot:()=>nativeMatchReferee.snapshot(),nativeRestartTakeSnapshot:()=>nativeRestartTake,nativeRestartTakerSnapshot:()=>nativeRestartTakerId,nativeOffsideIdsSnapshot:()=>nativeMatchReferee.offsideIds(),nativeThrowHandsSnapshot:()=>nativeThrowHands?.snapshot()??null}:{}),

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
      nativeContactMaterialSnapshot:()=>Object.freeze({historicalCarryPhysics:false,...contactMaterial,shoe:shoeBridge.contactMaterialProfile}),
      nativeFundamentalsSnapshot:()=>nativeFundamentals,
      nativePlayerObjectivesSnapshot:()=>playerObjectives,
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
