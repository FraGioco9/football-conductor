import {CANONICAL_BEHAVIOR_PROFILE} from './native-fundamental-mask.mjs';
// SE-03D: shared construction and live tick ownership for modern sessions.
// Adapters still supply the existing, explicitly transitional initial state
// and native option sets; no fixture-specific laws or tuning live here.
// Each invocation owns exactly one original core and one mover.
import {createEngine,CANONICAL_PHYSICS_PROFILE} from './core.mjs';
import {createPlayerMovement,readCanonicalMovementFutureState,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS} from './player-movement.mjs';
import {createSmallSidedMovementSession} from './small-sided-lab-scenarios.mjs';
import {stepCanonicalTick} from './canonical-tick.mjs';
import {validateCarryMovementIntent,resolveNativeCarryIntentActor} from './solo-carry-phases.mjs';
import {isValidatedModernScenario,constructAdmittedModernAdapter} from './canonical-scenario.mjs';

// UNI-03: the modern scenario boundary must consume exactly one fresh
// runtime admission. The low-level unadmitted API remains executable for
// explicit historical/research comparators; it is not a modern fallback.
const admissions=new WeakMap(),modernSessions=new WeakSet();
// Object identity, not a string or copyable property, is modern route provenance.
export function isAdmittedModernSession(session){return modernSessions.has(session);}
const kinds=new Set(['movement','action','full-field']);
// Only the private issued token for this exact descriptor can reach the
// original adapter. There is deliberately no caller-supplied constructor.
export function assertFreshModernAdmission(admission,descriptor){
 const record=admissions.get(admission);
 if(!record||record.used||record.expected!==descriptor)
  throw new TypeError('Fresh canonical runtime admission required');
}
function admitRuntime(admission,options){
 if(admission===null)return null;
 const record=admissions.get(admission);
 if(!record||record.used)throw new TypeError('Fresh canonical runtime admission required');
 const kind=record.kind,fixture=options?.diagnosticSmallSidedSituation??null;
 if(options?.canonicalPhysicalProfile!==CANONICAL_PHYSICS_PROFILE||
    (kind==='movement'?(fixture!==null||options.canonicalBehaviorProfile!=null):
     options.canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||
     fixture===null||(kind==='full-field')!==(fixture==='full-field-native')))
  throw new TypeError('Modern admission requires original canonical profiles and matching context');
 const {fixtureId,side,variantIndex}=record.expected;
 if(kind!=='movement'&&(fixture!==fixtureId||options.diagnosticSmallSidedSide!==side||
    options.diagnosticSmallSidedVariantIndex!==variantIndex))
  throw new TypeError('Canonical admission does not match normalized initial fixture');
 record.used=true;
 return record;
}

const reads=Object.freeze([
 'canonicalPhysicalTopologySnapshot','footContactSnapshot','footContactTimelineSnapshot',
 'footContactSolverSnapshot','smallSidedBodyGuardSnapshot','nativeControlSnapshot',
 'uniformAutonomousActionSnapshot','groundLeadDeliverySnapshot','physicalRejectionAuditSnapshot',
 'latestLabReceptionSnapshot','nativeCarryContactEventsSnapshot','duelTransitionSnapshot',
 'nativeKeeperSnapshots','keeperDiveSnapshot','nativeFundamentalsSnapshot','nativeAerialSurfacesSnapshot',
 'nativeMatchRefereeSnapshot','nativeRestartTakeSnapshot','nativeRestartTakerSnapshot','nativePlayedTicksSnapshot',
 'nativeAttackPolaritySnapshot','nativeRestartMaskSnapshot','nativeThrowHandsSnapshot'
]);
function readEvidence(runtime,readAdapterState,readMovementState){
 const {engine,mover}=runtime;
 const evidence=Object.fromEntries(reads.map(name=>[name,engine[name]?.()??null]));
 // Return detached data, never a body, controller, callback or mutable live object.
 return Object.freeze(structuredClone({physics:engine.snapshot(),spin:engine.angularVelocity(),movement:mover.snapshot(),
  futureCore:engine.canonicalFutureStateSnapshot(),futureMovement:readMovementState(),
  adapter:readAdapterState(),...evidence}));
}

// Admission is an in-process provenance invariant, not an authorization
// substitute for the DEV/server boundary. It is not a profile selector.
export function createExclusiveModernSession(RAPIER,descriptor){
 if(!isValidatedModernScenario(descriptor)||!kinds.has(descriptor.kind))
  throw new TypeError('Validated modern scenario descriptor required');
 const admission=Object.freeze({}),record={kind:descriptor.kind,used:false,runtime:null,session:null,expected:descriptor};
 admissions.set(admission,record);
 let session;
 try{
  session=constructAdmittedModernAdapter(RAPIER,descriptor,admission);
  const runtime=record.runtime;
  if(!record.used||!runtime||!session||session!==record.session||
     session.canonicalActionJournalSnapshot!==runtime.engine.canonicalActionJournalSnapshot||
     session.canonicalPhysicalTopologySnapshot!==runtime.engine.canonicalPhysicalTopologySnapshot||
     typeof session.step!=='function'||typeof session.dispose!=='function')
   throw new TypeError('Modern session must own its admitted original runtime');
  modernSessions.add(session);
  return session;
 }catch(error){
  try{session?.dispose?.();}finally{record.runtime?.dispose();}
  throw error;
 }finally{admissions.delete(admission);}
}

function samePrior(prior,actual){
 return prior?.version===actual.version&&prior.tick===actual.tick&&prior.time===actual.time&&
  prior.nearGround===actual.nearGround&&['position','velocity'].every(key=>
   ['x','y','z'].every(axis=>Object.is(prior.ball?.[key]?.[axis],actual.ball[key][axis])));
}

export function createCanonicalRuntime(RAPIER,initial,engineOptions,resolveMovementOptions,modernAdmission=null){
 const admission=admitRuntime(modernAdmission,engineOptions);
 if(typeof resolveMovementOptions!=='function')throw new TypeError('Canonical runtime requires a movement configuration resolver');
 const engine=createEngine(RAPIER,initial,engineOptions);
 const modern=engineOptions?.canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE;
 try{
  // Resolve the mover against the same original engine's capabilities.
  const movementOptions=resolveMovementOptions(engine);
  const topology=engine.canonicalPhysicalTopologySnapshot?.()??null;
  if(topology?.bodies.length&&movementOptions.researchSmallSidedBodyFeedback!==true)
   throw new TypeError('Canonical physical participants require shared mover feedback');
  if(admission?.kind==='movement'&&(movementOptions.researchRunningScenario!==admission.expected.fixtureId||
    movementOptions.researchRunningSide!==admission.expected.side))
   throw new TypeError('Canonical movement admission requires original actor and intent');
  const movementSession=createSmallSidedMovementSession(movementOptions,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,
   engineOptions?.canonicalBehaviorProfile??null,engine.nativePlayerObjectivesSnapshot?.()??null);
  const movementEvidenceAuthority=Object.freeze({});
  const mover=createPlayerMovement(movementOptions,movementSession,movementEvidenceAuthority);
  // Only the runtime that constructed the authenticated binding owns fixture
  // provenance. Keep the mover's projection fixture-free and detached.
  const readMovementState=()=>{
   const {tick,players,configuration,activeIds,...future}=readCanonicalMovementFutureState(mover,movementEvidenceAuthority);
   return {tick,players,configuration,activeIds,originalFixture:movementSession?.fixture??null,...future};
  };
  let disposed=false,boundSession=null;
  const runtime=Object.freeze({engine,mover,
   bindSession(session,readAdapterState){
    if(disposed||boundSession!==null||!session||typeof readAdapterState!=='function'||
       session.canonicalActionJournalSnapshot!==engine.canonicalActionJournalSnapshot||
       session.canonicalPhysicalTopologySnapshot!==engine.canonicalPhysicalTopologySnapshot)
     throw new TypeError('One original adapter session required');
    // Raw research comparators can still run; only canonical physical worlds
    // expose the new parity evidence. Registration never changes their laws.
    boundSession=Object.freeze({...session,...(topology===null?{}:{
     canonicalRuntimeEvidenceSnapshot:()=>{if(disposed)throw new Error('Canonical runtime disposed');return readEvidence(runtime,readAdapterState,readMovementState);},
     canonicalRuntimeRecorderEvidenceSnapshot:()=>{if(disposed)throw new Error('Canonical runtime disposed');return engine.canonicalRecorderFutureStateSnapshot();}
    })});
    if(admission)admission.session=boundSession;
    return boundSession;
   },
   step(prior,options){
    if(disposed)throw new Error('Canonical runtime disposed');
    if(admission){
     const actual=engine.snapshot();
     if(!samePrior(prior,actual))throw new TypeError('Original current physical snapshot required');
     if((options?.physicalFrame??true)!==(admission.kind!=='movement'))
      throw new TypeError('Modern physical frame must match admitted participant context');
     if(admission.kind==='movement'&&options?.context?.runningDestinationIntent==null)
       throw new TypeError('Modern running requires an explicit destination request');
      prior=actual;
    }
    if(modern){
     const control=engine.nativeControlSnapshot();
     if(!control||control.tick!==prior?.tick||control.officialPossession!==false)
      throw new TypeError('Current original native control receipt required');
     const context=options?.context===undefined?{}:options.context;
     if(options===null||!context||Object.getPrototypeOf(context)!==Object.prototype||
        Reflect.ownKeys(context).some(key=>typeof key!=='string'||!Object.prototype.propertyIsEnumerable.call(context,key)))
      throw new TypeError('Invalid canonical tick context');
     if(context.collectiveControl!==undefined&&context.collectiveControl!==control)
      throw new TypeError('Canonical runtime rejects a substituted control receipt');
     const action=engine.uniformAutonomousActionSnapshot();
     // Acquire the sole observation from the original live world, not a LAB.
     const intent=validateCarryMovementIntent(context.carryMovementIntent??null);
     const movement=mover.snapshot(),ids=topology.bodies.map(body=>body.id);
     const actor=resolveNativeCarryIntentActor({intent,activeIds:ids,control,
      players:movement.players,allowedFundamentals:engine.nativeFundamentalsSnapshot()});
     const previous=movement.smallSidedMovementDecisions?.find(d=>d.soleBrakeTrial?.dispatched===true);
     const sampleActor=intent?.stop?actor:actor===null&&previous&&ids.includes(previous.id)&&
       (ids.length===1||control.kind==='controlled'&&control.playerId===previous.id)?previous.id:null;
     const soleSample=sampleActor===null?null:engine.nativeSoleBrakeObservation(sampleActor);
     // The original core owns actual prior delivery and action evidence.
     // Adapter requests cannot replace them with a synthetic receipt.
     return stepCanonicalTick(engine,mover,prior,{...options,context:{...context,
      collectiveControl:control,priorNativeAction:action?.tick===prior.tick?action:null,
      carryMovementIntent:intent,priorSoleBrakeObservation:soleSample,
       priorGroundLeadDelivery:engine.groundLeadDeliverySnapshot()}});
    }
    return stepCanonicalTick(engine,mover,prior,options);
   },
   dispose(){if(!disposed){disposed=true;if(boundSession)modernSessions.delete(boundSession);engine.dispose();}}
  });
  if(admission)admission.runtime=runtime;
  return runtime;
 }catch(error){engine.dispose();throw error;}
}
