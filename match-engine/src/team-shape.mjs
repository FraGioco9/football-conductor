import {attackDirection,oppositeTeam,validateAttackPolarity} from './match-directions.mjs';
// Team shape: where each outfield player belongs, for any formation. A layout
// is plain data (ten slots); every rule below reads only depths and widths, so
// no formation, line or shirt number is ever named. It moves nobody and plays
// no ball: it returns places on the pitch.
const freeze=Object.freeze;
const bounded=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
// Kick-off places in the attacking frame (x towards the attacked goal), from
// shirt 2 to 11, back to front. Test values for the DEV engine.
export const FORMATION_LAYOUTS=freeze({
 '4-3-3':freeze([[-35,-22],[-35,-8],[-35,8],[-35,22],[-20,-16],[-20,0],[-20,16],[-5,-18],[-5,0],[-5,18]].map(freeze)),
 '4-4-2':freeze([[-35,-22],[-35,-8],[-35,8],[-35,22],[-20,-22],[-20,-7],[-20,7],[-20,22],[-5,-7],[-5,7]].map(freeze)),
 '3-5-2':freeze([[-35,-14],[-35,0],[-35,14],[-24,-24],[-20,-10],[-23,0],[-20,10],[-24,24],[-5,-7],[-5,7]].map(freeze))
});
export const DEFAULT_FORMATIONS=freeze({home:'4-3-3',away:'4-3-3'});
const KEEPER_PLACE=freeze([-48,0]);

export function resolveFormations(input=DEFAULT_FORMATIONS){
 const teams=input&&Object.getPrototypeOf(input)===Object.prototype?Reflect.ownKeys(input):[];
 if(teams.length!==2||!['home','away'].every(t=>Object.hasOwn(input,t)&&Object.hasOwn(FORMATION_LAYOUTS,input[t])))
  throw new RangeError('Unknown team formations');
 return freeze({home:input.home,away:input.away});
}

// The block follows the ball up, down and across the pitch. With the ball it
// opens up; without it, it closes ranks. Metres in the attacking frame.
const BLOCK=freeze({
 attacking:freeze({rearM:-19,follow:0.5,lengthM:37,halfWidthM:21,shift:0.3}),
 defending:freeze({rearM:-20,follow:0.45,lengthM:31,halfWidthM:15.5,shift:0.45})
});
// Ball wide near the opponents' goal: the forwards away from the ball leave
// their block places and attack the goal area, one near post, one far post.
const BOX=freeze({fromM:22,wideM:16,nearPostM:3,farPostM:-6});
const REAR_LIMIT_M=-43,FRONT_LIMIT_M=44,DEFENDING_FRONT_LIMIT_M=34,SIDE_LIMIT_M=31;
export function planBlock(layout,{ballU,ballV,attacking,frontLimit=Infinity}){
 const depths=layout.map(s=>s[0]),back=Math.min(...depths),span=Math.max(1,Math.max(...depths)-back);
 const wide=Math.max(1,...layout.map(s=>Math.abs(s[1]))),b=attacking?BLOCK.attacking:BLOCK.defending;
 const rear=bounded(b.rearM+b.follow*ballU,REAR_LIMIT_M,FRONT_LIMIT_M);
 const front=Math.max(rear,Math.min(rear+b.lengthM,attacking?FRONT_LIMIT_M:DEFENDING_FRONT_LIMIT_M,frontLimit));
 const centre=bounded(b.shift*ballV,-(SIDE_LIMIT_M-b.halfWidthM),SIDE_LIMIT_M-b.halfWidthM);
 const places=layout.map(([depth,width])=>({u:rear+(front-rear)*(depth-back)/span,v:centre+b.halfWidthM*width/wide,lastLine:depth-back<3}));
 const side=Math.sign(ballV);
 if(attacking&&ballU>=BOX.fromM&&Math.abs(ballV)>=BOX.wideM){
  // Shirts of the front line, from the ball side to the far side. A winger on
  // the ball side stays out to give the cross; the last two go in.
  const forwards=layout.flatMap(([depth],i)=>depth-back===span?[i]:[]).sort((a,b)=>side*(places[b].v-places[a].v));
  forwards.slice(-2).forEach((i,n)=>{places[i].u=Math.max(rear,Math.min(FRONT_LIMIT_M,frontLimit));places[i].v=side*(n?BOX.farPostM:BOX.nearPostM);});
 }
 return freeze(places.map(freeze));
}

// The same staged players, each outfielder standing in his kick-off place.
// Whoever is staged on the centre spot stays there to take the kick-off.
export function lineUp(players,formations){
 const {base}=createTeamShape(formations);
 return freeze(players.map(p=>{
  const own=base[p.id];
  if(p.role==='goalkeeper'||Math.hypot(p.x,p.y)<1||own.x===p.x&&own.y===p.y)return p;
  return freeze({...p,x:own.x,y:own.y,baseX:own.x,baseY:own.y});
 }));
}

export function createTeamShape(formations=DEFAULT_FORMATIONS){
 const chosen=resolveFormations(formations);
 const layout=team=>FORMATION_LAYOUTS[chosen[team]];
 const base=freeze(Object.fromEntries(['home','away'].flatMap(team=>[KEEPER_PLACE,...layout(team)].map(([depth,width],index)=>
  [team+'-'+(index+1),freeze({x:attackDirection(team,1)*depth,y:width})]))));
 // Live places of all twenty outfield players. Nobody of the team on the ball
 // is sent beyond the opponents' last line, the ball and the halfway line.
 function places({ball,possessionTeam=null,attackPolarity=1}){
  validateAttackPolarity(attackPolarity);
  if(![ball?.x,ball?.y].every(Number.isFinite))throw new TypeError('Ball position required');
  const result={};
  const plan=(team,attacking,frontLimit)=>{
   const dir=attackDirection(team,attackPolarity);
   const block=planBlock(layout(team),{ballU:dir*ball.x,ballV:ball.y,attacking,frontLimit});
   block.forEach((p,index)=>{result[team+'-'+(index+2)]=freeze({x:dir*p.u,y:p.v,lastLine:p.lastLine});});
   return Math.min(...block.map(p=>p.u));
  };
  const attacking=possessionTeam??null,defending=attacking?oppositeTeam(attacking):null;
  if(!attacking){plan('home',false);plan('away',false);return freeze(result);}
  const rear=plan(defending,false),dir=attackDirection(attacking,attackPolarity);
  plan(attacking,true,Math.max(0,dir*ball.x,-rear)-0.5);
  return freeze(result);
 }
 return freeze({formations:chosen,base,places});
}
