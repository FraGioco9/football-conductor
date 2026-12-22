// Test-only starting positions for the pure decision contracts. The original
// 22 identities are kept; only the named actors are moved before the decision.
import {INITIAL_PLAYERS} from '../../src/player-movement.mjs';
const ball=(x,y,vx=0,vy=0)=>Object.freeze({preset:'roll',seed:'staged-lineup',x,y,z:0,vx,vy,vz:0});
export const STAGED_BALLS=Object.freeze({
 tackle:Object.freeze({home:ball(-30,0,0.28),away:ball(30,0,-0.28)}),
 interception:Object.freeze({home:ball(-30,0,-2),away:ball(30,0,2)}),
 save:Object.freeze({home:ball(-47.7,1.2,-3,1),away:ball(47.7,-1.2,3,-1)}),
 cross:Object.freeze({home:ball(30,24),away:ball(-30,-24)})
});
const other=side=>side==='home'?'away':'home';
function stage(positions){
 return Object.freeze(INITIAL_PLAYERS.map(p=>{
  const at=positions[p.id];
  return at?Object.freeze({...p,...at,baseX:at.x,baseY:at.y,vx:0,vy:0,blockedBy:null}):p;
 }));
}
const direction=side=>side==='home'?1:-1;
export const stageGoalkeeperSave=(side,b)=>stage({[side+'-1']:{x:b.x-direction(side)*0.28,y:b.y}});
export const stageDefender=(side,b)=>stage({
 [side+'-7']:{x:b.x-direction(side)*0.28,y:b.y},
 [other(side)+'-10']:{x:b.x+direction(side)*1.65,y:b.y+1.2}
});
export const stageWideCross=(side,b)=>stage({
 [side+'-10']:{x:b.x-direction(side)*0.28,y:b.y},
 [side+'-9']:{x:direction(side)*43,y:b.y<0?-3:3}
});
