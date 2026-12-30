// Ball-free running scenes. HOME/AWAY setups mirror the same initial state.
import {RUNNING_LAB_SCENARIOS} from './running-capacity.mjs';
export const MOVEMENT_LAB_SCENARIOS=Object.freeze(RUNNING_LAB_SCENARIOS.map(s=>Object.freeze({
 id:s.id,title:'Movement · '+s.title,
 description:'One active reference-50 runner, no ball pursuit or contact. Canonical 60Hz movement.',
 home:Object.freeze({preset:'roll',seed:'me-loc-'+s.id,x:0,y:30,z:0,vx:0,vy:0,vz:0}),
 focusNumber:10,phase:'LOC-02B',officialMatchResult:false,shoeSourceEnabled:false,ballFree:true
})));
export function movementLabScenario(id,side='home'){
 if(!['home','away'].includes(side))throw new TypeError('Known HOME/AWAY side required');
 const s=MOVEMENT_LAB_SCENARIOS.find(x=>x.id===id);
 if(!s)throw new RangeError('Unknown movement scene');
 const initial=side==='home'?s.home:Object.freeze({...s.home,seed:s.home.seed+'-away',x:-s.home.x});
 return Object.freeze({spec:s,side,initial,focusId:side+'-'+s.focusNumber});
}
