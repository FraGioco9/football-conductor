// A player's objective guides that player's own next choice, never a result:
// it cannot create a contact, a possession, a tackle or a goal, and a touch
// still needs the same authentic shoe START as any other. A situation without
// objectives (11v11 included) passes null and keeps the ordinary choices.
//  clear          - own touch on the ball sends it away from the own goal
//  beat-and-shoot - dribble past the nearest opponent, then shoot
//  combine-and-shoot - shoot with room, pass to a better placed teammate,
//                      otherwise take the opponent on
export const NATIVE_PLAYER_OBJECTIVES=Object.freeze(['clear','beat-and-shoot','combine-and-shoot']);
// Both attacking objectives take an opponent on and never clear the ball.
export const objectiveTakesOpponentOn=objective=>objective==='beat-and-shoot'||objective==='combine-and-shoot';
export function createNativePlayerObjectives(assignments=null){
 if(assignments===null)return null;
 const entries=Object.entries(assignments);
 if(!entries.length||entries.some(([id,objective])=>!id||!NATIVE_PLAYER_OBJECTIVES.includes(objective)))
  throw new TypeError('Known native player objectives required');
 return Object.freeze(Object.fromEntries(entries));
}
export function nativePlayerObjective(objectives,playerId){
 return objectives!==null&&Object.hasOwn(objectives,playerId)?objectives[playerId]:null;
}
