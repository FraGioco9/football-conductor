import {CANONICAL_BEHAVIOR_PROFILE} from './native-fundamental-mask.mjs';
// SE-03D: shared construction and live tick ownership for modern sessions.
// Adapters still supply the existing, explicitly transitional initial state
// and native option sets; no fixture-specific laws or tuning live here.
// Each invocation owns exactly one original core and one mover.
import {createEngine} from './core.mjs';
import {createPlayerMovement,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS} from './player-movement.mjs';
import {createSmallSidedMovementSession} from './small-sided-lab-scenarios.mjs';
import {stepCanonicalTick} from './canonical-tick.mjs';

export function createCanonicalRuntime(RAPIER,initial,engineOptions,resolveMovementOptions){
 if(typeof resolveMovementOptions!=='function')throw new TypeError('Canonical runtime requires a movement configuration resolver');
 const engine=createEngine(RAPIER,initial,engineOptions);
 const modern=engineOptions?.canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE;
 try{
  // Resolve the mover against the same original engine's capabilities.
  const movementOptions=resolveMovementOptions(engine);
  const topology=engine.canonicalPhysicalTopologySnapshot?.()??null;
  if(topology?.bodies.length&&movementOptions.researchSmallSidedBodyFeedback!==true)
   throw new TypeError('Canonical physical participants require shared mover feedback');
  const movementSession=createSmallSidedMovementSession(movementOptions,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,
   engineOptions?.canonicalBehaviorProfile??null);
  const mover=createPlayerMovement(movementOptions,movementSession);
  let disposed=false;
  return Object.freeze({engine,mover,
   step(prior,options){
    if(disposed)throw new Error('Canonical runtime disposed');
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
     // The original core owns actual prior delivery and action evidence.
     // Adapter requests cannot replace them with a synthetic receipt.
     return stepCanonicalTick(engine,mover,prior,{...options,context:{...context,
      collectiveControl:control,priorNativeAction:action?.tick===prior.tick?action:null,
      priorGroundLeadDelivery:engine.groundLeadDeliverySnapshot()}});
    }
    return stepCanonicalTick(engine,mover,prior,options);
   },
   dispose(){if(!disposed){disposed=true;engine.dispose();}}
  });
 }catch(error){engine.dispose();throw error;}
}
