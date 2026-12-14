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
 try{
  // Resolve the mover against the same original engine's capabilities.
  const movementOptions=resolveMovementOptions(engine);
  const topology=engine.canonicalPhysicalTopologySnapshot?.()??null;
  if(topology?.bodies.length&&movementOptions.researchSmallSidedBodyFeedback!==true)
   throw new TypeError('Canonical physical participants require shared mover feedback');
  const movementSession=createSmallSidedMovementSession(movementOptions,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  const mover=createPlayerMovement(movementOptions,movementSession);
  let disposed=false;
  return Object.freeze({engine,mover,
   step(prior,options){
    if(disposed)throw new Error('Canonical runtime disposed');
    return stepCanonicalTick(engine,mover,prior,options);
   },
   dispose(){if(!disposed){disposed=true;engine.dispose();}}
  });
 }catch(error){engine.dispose();throw error;}
}
