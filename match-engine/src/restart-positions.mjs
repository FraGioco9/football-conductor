import {withoutOffsideMates} from './offside.mjs';
import {attackDirection} from './match-directions.mjs';
// Real-football restart positions: who must stand where before the ball may be
// played, where everybody goes meanwhile, and whom the taker aims at. Pure
// geometry only: it moves no player, plays no ball and decides no outcome.
export const RESTART_CIRCLE_M=9.15;
export const RESTART_THROW_IN_M=2;
export const RESTART_PATIENCE_TICKS=480;
const PENALTY_AREA=Object.freeze({x:36,y:20.16});
const TARGET_MARGIN_M=.5,SETTLED_M=4,BODY_MAX=Object.freeze({x:52.06,y:33.56});
const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const byId=(a,b)=>a.id.localeCompare(b.id);
const requiredGap=kind=>kind==='throw-in'?RESTART_THROW_IN_M:kind==='goal-kick'?0:RESTART_CIRCLE_M;

// True once every player stands where the law asks. `marginM` lets the taker
// start the approach only when nobody is standing exactly on the limit.
export function restartPositionsLawful({kind,team,takerId,spot,players,attackPolarity=1,marginM=0}={}){
 if(!Array.isArray(players)||![spot?.x,spot?.y].every(Number.isFinite))throw new TypeError('Restart spot and players required');
 return players.every(p=>{
  if(p.id===takerId)return true;
  if(kind==='kickoff'&&p.x*attackDirection(p.team,attackPolarity)>-marginM)return false;
  if(p.team===team)return true;
  if(kind==='goal-kick')return p.x*Math.sign(spot.x)<=PENALTY_AREA.x-marginM||Math.abs(p.y)>=PENALTY_AREA.y+marginM;
  // Close to goal, defenders may stand on their own goal line between the posts.
  return gap(p,spot)>=requiredGap(kind)+marginM||kind==='indirect-free-kick'&&
   p.x*-attackDirection(p.team,attackPolarity)>=GOAL_LINE_X-.4&&Math.abs(p.y)<=GOAL_HALF_WIDTH_M;
 });
}

const GOAL_LINE_X=BODY_MAX.x,GOAL_HALF_WIDTH_M=3.66;
function clearOfSpot(target,spot,radius){
 const distance=gap(target,spot);
 if(distance>=radius)return target;
 const ux=distance>1e-6?(target.x-spot.x)/distance:0,uy=distance>1e-6?(target.y-spot.y)/distance:-Math.sign(spot.y)||1;
 const out={x:clamp(spot.x+ux*radius,BODY_MAX.x),y:clamp(spot.y+uy*radius,BODY_MAX.y)};
 // Shut in by a touchline or goal line: leave towards the pitch instead.
 return gap(out,spot)>=radius-.05?out:{x:clamp(spot.x-Math.sign(spot.x)*radius*.7072,BODY_MAX.x),y:clamp(spot.y-(Math.sign(spot.y)||1)*radius*.7072,BODY_MAX.y)};
}

// Corner shape in the attacking team's frame: x towards the attacked goal, y
// positive on the side of the corner. Near post, middle, penalty spot, far
// post, far side, two at the edge, a short option and two staying back.
const CORNER_ATTACK=Object.freeze([[47,3],[46.5,-1],[41.5,1],[46,-6],[42,-8],[33,5],[33,-8],[50.3,24],[3,9],[3,-9]]);
const CORNER_DEFENCE=Object.freeze([[49,2.6],[48.5,-1],[43.5,.8],[48,-5.6],[44,-7.6],[50.5,4.6],[35.5,4.6],[35.5,-7.6],[43.6,28],[10,0]]);

// Three team-mates offer themselves for a throw (along the line, inside, back)
// and two opponents pick up the nearest of them from their own goal's side.
const THROW_SUPPORT=Object.freeze([[8,4],[1,11],[-9,6]]),THROW_REACH_M=20;

function assignSlots(actors,slots){
 const pairs=actors.flatMap(p=>slots.map((slot,index)=>({p,index,d:gap(p,slot)})))
  .sort((a,b)=>a.d-b.d||byId(a.p,b.p)||a.index-b.index);
 const taken=new Set(),result={};
 for(const {p,index} of pairs)if(!result[p.id]&&!taken.has(index)){result[p.id]=slots[index];taken.add(index);}
 return result;
}

// One destination for every player but the taker, fixed when the ball is placed.
// `base` holds the formation position of each player for the current ends.
export function planRestartTargets({kind,team,takerId,spot,players,base,attackPolarity=1}={}){
 const targets={};
 for(const p of players)if(p.id!==takerId)targets[p.id]={x:base[p.id].x,y:base[p.id].y};
 if(kind==='throw-in'){
  const dir=attackDirection(team,attackPolarity),side=Math.sign(spot.y)||1;
  const nearest=(own,count)=>players.filter(p=>(p.team===team)===own&&p.id!==takerId&&p.role!=='goalkeeper')
   .sort((a,b)=>gap(a,spot)-gap(b,spot)||byId(a,b)).slice(0,count);
  const slot=(ahead,inside)=>({x:clamp(spot.x+dir*ahead,BODY_MAX.x),y:clamp(spot.y-side*inside,BODY_MAX.y)});
  Object.assign(targets,assignSlots(nearest(true,3),THROW_SUPPORT.map(([ahead,inside])=>slot(ahead,inside))),
   assignSlots(nearest(false,2),THROW_SUPPORT.slice(0,2).map(([ahead,inside])=>slot(ahead+3,inside+1))));
 }
 if(kind==='corner'){
  const dir=attackDirection(team,attackPolarity),side=Math.sign(spot.y)||1;
  const place=([x,y])=>({x:dir*x,y:side*y});
  const outfield=wanted=>players.filter(p=>p.team===wanted&&p.id!==takerId&&p.role!=='goalkeeper');
  Object.assign(targets,assignSlots(outfield(team),CORNER_ATTACK.map(place)),
   assignSlots(outfield(team==='home'?'away':'home'),CORNER_DEFENCE.map(place)));
  const keeper=players.find(p=>p.team!==team&&p.role==='goalkeeper');
  if(keeper)targets[keeper.id]=place([51,.6]);
 }
 const radius=requiredGap(kind);
 for(const p of players)if(radius&&p.id!==takerId&&p.team!==team){
  const onLine={x:-attackDirection(p.team,attackPolarity)*GOAL_LINE_X,y:clamp(spot.y*.3,GOAL_HALF_WIDTH_M-1)};
  targets[p.id]=kind==='indirect-free-kick'&&p.role==='goalkeeper'&&gap(onLine,spot)<radius+TARGET_MARGIN_M?onLine:
   clearOfSpot(targets[p.id],spot,radius+TARGET_MARGIN_M);
 }
 return Object.freeze(Object.fromEntries(Object.entries(targets).map(([id,t])=>[id,Object.freeze(t)])));
}

// Where the taker lines up and the way he then faces. A corner is struck along
// the goal line, so he starts from behind the ball on the touchline side.
export function planRestartApproach({kind,team,spot,attackPolarity=1}={}){
 const dir=attackDirection(team,attackPolarity);
 if(kind!=='corner')return Object.freeze({direction:Object.freeze({x:dir,y:0}),runUpM:1.2});
 return Object.freeze({direction:Object.freeze({x:-dir*.17,y:-(Math.sign(spot.y)||1)*.985}),runUpM:.55});
}

// The ball never leaves through the body of the player who strikes it.
export function restartTakerBehindBall({taker,ball,delivery}={}){
 const dx=ball.x-taker.x,dy=ball.y-taker.y,tx=delivery.target.x-ball.x,ty=delivery.target.y-ball.y;
 return dx*tx+dy*ty>-.05*Math.hypot(dx,dy)*Math.hypot(tx,ty);
}

const TAKER_CLEARANCE_M=2.5;
// Having played the ball, the taker leaves it to somebody else: out of its way
// first, then back towards his own position without crossing it.
export function planReleasedTaker({taker,ball,velocity={x:0,y:0},base}={}){
 const speed=Math.hypot(velocity.x,velocity.y),dx=taker.x-ball.x,dy=taker.y-ball.y,distance=Math.hypot(dx,dy);
 const place=(x,y)=>Object.freeze({x:clamp(x,BODY_MAX.x),y:clamp(y,BODY_MAX.y)});
 if(distance<TAKER_CLEARANCE_M){
  // Behind a moving ball he just stops; in front of it he steps aside.
  const ux=speed>.3?velocity.x/speed:0,uy=speed>.3?velocity.y/speed:0,ahead=dx*ux+dy*uy;
  if(speed>.3&&ahead<=0)return place(taker.x,taker.y);
  const side=Math.sign(ux*dy-uy*dx)||1;
  return speed>.3?place(taker.x-uy*side*2,taker.y+ux*side*2):
   distance>1e-6?place(taker.x+dx/distance*2,taker.y+dy/distance*2):place(taker.x-Math.sign(taker.x||1)*2,taker.y);
 }
 const length=gap(taker,base);
 if(length<.5)return place(base.x,base.y);
 const hx=(base.x-taker.x)/length,hy=(base.y-taker.y)/length,along=-dx*hx-dy*hy,off=-dx*hy+dy*hx;
 if(along<=0||along>=length||Math.abs(off)>=TAKER_CLEARANCE_M)return place(base.x,base.y);
 return place(taker.x,taker.y);
}

// Where the thrower waits: behind the ball, unless he is what keeps an opponent
// from leaving it. Next to a corner flag there is no way out between him and the
// goal line, so he opens it by stepping along the touchline, away from both.
const THROW_WAIT_M=1.6,THROW_GIVE_WAY_M=2.4,THROW_GIVE_WAY_TICKS=300,BODY_LANE_M=1.1;
export function planWaitingThrower({placement,players,tick}={}){
 const {spot,assignedTeam:team}=placement,behind=spot.y-Math.sign(spot.y)*THROW_WAIT_M;
 const near=players.filter(p=>p.team!==team&&gap(p,spot)<RESTART_THROW_IN_M+.1).sort((a,b)=>gap(a,spot)-gap(b,spot)||byId(a,b))[0];
 const shutIn=near&&BODY_MAX.x-Math.abs(spot.x)<BODY_LANE_M&&(near.x-spot.x)*Math.sign(spot.x)>-.3;
 if(!shutIn&&!(near&&tick-placement.tick>=THROW_GIVE_WAY_TICKS))return Object.freeze({x:clamp(spot.x,BODY_MAX.x),y:behind});
 const away=shutIn||Math.abs(spot.x)+THROW_GIVE_WAY_M>BODY_MAX.x?-Math.sign(spot.x):Math.sign(spot.x-near.x)||1;
 return Object.freeze({x:clamp(spot.x+away*THROW_GIVE_WAY_M,BODY_MAX.x),y:behind});
}

// The taker waits for lawful positions, then for the shape, but not forever.
export function restartTakerMayGo({placement,players,targets,tick,attackPolarity=1}={}){
 if(!restartPositionsLawful({kind:placement.kind,team:placement.assignedTeam,takerId:placement.takerId,spot:placement.spot,
  players,attackPolarity,marginM:.1}))return false;
 if(!['corner','throw-in'].includes(placement.kind)||tick-placement.tick>=RESTART_PATIENCE_TICKS)return true;
 if(placement.kind==='throw-in')return players.some(p=>p.team===placement.assignedTeam&&p.id!==placement.takerId&&p.role!=='goalkeeper'&&
  gap(p,placement.spot)>=4&&gap(p,placement.spot)<=THROW_REACH_M-5);
 return players.every(p=>p.id===placement.takerId||!targets[p.id]||gap(p,targets[p.id])<=SETTLED_M);
}

const laneClear=(from,to,opponents,width)=>{
 const length=gap(from,to),ux=(to.x-from.x)/length,uy=(to.y-from.y)/length;
 return opponents.every(q=>{
  const along=(q.x-from.x)*ux+(q.y-from.y)*uy;
  return along<=0||along>=length+1||Math.abs((q.x-from.x)*uy-(q.y-from.y)*ux)>=width;
 });
};
const TAKER_FORWARD_COS=.7;
// The taker's choice: a free team-mate nearby, or a long ball. It only picks a
// real team-mate to aim at; the flight and what follows stay physical.
export function chooseRestartDelivery({placement,players:everybody,attackPolarity=1}={}){
 const {kind,assignedTeam:team,takerId,spot,tick}=placement;
 // Only a free kick can put a receiver offside.
 const players=kind==='indirect-free-kick'?withoutOffsideMates({id:takerId,team},spot,everybody,attackPolarity):everybody;
 const mates=players.filter(p=>p.team===team&&p.id!==takerId&&p.role!=='goalkeeper').sort(byId);
 const opponents=players.filter(p=>p.team!==team),dir=attackDirection(team,attackPolarity);
 const mix=Math.imul((tick|0)+1,0x9e3779b1)>>>8,pick=list=>list.length?list[mix%list.length]:null;
 const space=p=>Math.min(...opponents.map(q=>gap(p,q)));
 const near=(min,max,room)=>mates.filter(p=>gap(p,spot)>=min&&gap(p,spot)<=max&&space(p)>=room&&laneClear(spot,p,opponents,2))
  .sort((a,b)=>gap(a,spot)-gap(b,spot)||byId(a,b));
 const deliver=(style,p)=>p&&Object.freeze({style,recipientId:p.id,target:Object.freeze({x:p.x,y:p.y})});
 if(kind==='kickoff'){
  // Square rather than straight back: the taker stands behind the ball.
  const square=near(5,26,4).filter(p=>Math.abs(p.y)>=Math.abs(p.x));
  return deliver('short',pick(square.length?square.slice(0,2):near(5,26,4).slice(0,1)));
 }
 // The taker runs straight up the pitch: a ball played too much across him
 // comes back off his own legs, which is a second touch.
 const clearOfTaker=p=>(p.x-spot.x)*dir>=TAKER_FORWARD_COS*gap(p,spot);
 if(kind==='goal-kick'){
  const short=near(7,24,8).filter(clearOfTaker)[0]??null;
  const long=pick(mates.filter(p=>gap(p,spot)>=27&&gap(p,spot)<=47&&(p.x-spot.x)*dir>=20));
  return short&&(mix>>>4)%2===0||!long?deliver('short',short):deliver('long',long);
 }
 if(kind==='corner'){
  const short=near(5,14,4)[0]??null;
  const area=pick(mates.filter(p=>p.x*dir>=38&&Math.abs(p.y)<=12&&gap(p,spot)>=26.5&&gap(p,spot)<=47));
  return short&&(mix>>>4)%4===0||!area?deliver('short',short):deliver('long',area);
 }
 if(kind==='indirect-free-kick'){
  const ahead=pick(mates.filter(p=>gap(p,spot)>=27&&gap(p,spot)<=47&&(p.x-spot.x)*dir>=15));
  // Never without a team-mate to aim at: somebody else must touch it next.
  const free=near(5,26,4);
  return deliver('short',free.find(clearOfTaker)??free[0]??null)??deliver('long',ahead)??
   deliver('short',mates.filter(p=>gap(p,spot)>=5).sort((a,b)=>gap(a,spot)-gap(b,spot)||byId(a,b))[0]??null);
 }
 if(kind==='throw-in'){
  const lane=near(4,THROW_REACH_M,2.5);
  // Failing a free lane, the team-mate with the most room around him.
  const roomiest=mates.filter(p=>gap(p,spot)>=4&&gap(p,spot)<=THROW_REACH_M).sort((a,b)=>space(b)-space(a)||byId(a,b));
  return deliver('throw',pick(lane.slice(0,3))??roomiest[0]??null);
 }
 return null;
}
