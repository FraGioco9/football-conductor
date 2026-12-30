// One shared answer to "where does the receiver want to go next?", used by
// the waiting stance and by the first touch itself. Decision only: nothing
// here moves a player, touches the ball, or promises control.
import {attackDirection} from './match-directions.mjs';

const finite=Number.isFinite;
const unit=(x,y)=>{const n=Math.hypot(x,y);return n>1e-9?{x:x/n,y:y/n}:null;};
// Relative ball speed a first touch may ask for: far enough to step into,
// close enough for the next stride to reach.
export const ORIENTED_FIRST_TOUCH_SPEED_MPS=2;
// Body-centre to ball-line distance of an open receiving stance. The shoe
// reaches the ball while the standing leg stays clear of its path.
export const OPEN_RECEIVING_REACH_M=0.37;
// Below this distance the outgoing ball would run into the player's own legs.
export const OWN_LEG_CLEARANCE_M=0.26;
const SPACE_AHEAD_M=6,CLEAR_SPACE_M=3.5;
const ANGLES=[0,20,-20,40,-40,60,-60,80,-80].map(a=>a*Math.PI/180);

// Forward unless opponents close that corridor; then the nearest open lane.
export function chooseReceivingDirection({receiver,opponents=[],attackPolarity=1,maxX=52,maxY=33.5}={}){
 if(!['home','away'].includes(receiver?.team)||![receiver.x,receiver.y].every(finite)||
    !Array.isArray(opponents)||opponents.some(p=>![p?.x,p?.y].every(finite)))
  throw new TypeError('Receiver and live opponents required for a receiving direction');
 const attack=attackDirection(receiver.team,attackPolarity);
 let best=null;
 for(const angle of ANGLES){
  const d={x:attack*Math.cos(angle),y:Math.sin(angle)};
  let space=CLEAR_SPACE_M;
  for(const p of opponents){
   const dx=p.x-receiver.x,dy=p.y-receiver.y;
   const along=Math.max(0,Math.min(SPACE_AHEAD_M,dx*d.x+dy*d.y));
   space=Math.min(space,Math.hypot(dx-along*d.x,dy-along*d.y));
  }
  const ex=receiver.x+d.x*SPACE_AHEAD_M,ey=receiver.y+d.y*SPACE_AHEAD_M;
  const outside=Math.max(0,Math.abs(ex)-maxX)+Math.max(0,Math.abs(ey)-maxY);
  const score=Math.cos(angle)+space/CLEAR_SPACE_M-outside*.5;
  if(!best||score>best.score+1e-9)best={direction:d,score};
 }
 return Object.freeze(best.direction);
}

// Open body stance: halfway between the incoming ball and the wanted
// direction. A ball running the same way as the receiver wants to go is met
// from beside its line, so it can continue instead of hitting the legs.
export function planOpenReceivingStance({receiver,meeting,ballVelocity,direction}={}){
 if(![receiver?.x,receiver?.y,meeting?.x,meeting?.y,ballVelocity?.x,ballVelocity?.y,direction?.x,direction?.y].every(finite))
  throw new TypeError('Finite receiving stance geometry required');
 const incoming=unit(ballVelocity.x,ballVelocity.y);
 if(!incoming)return null;
 const side={x:-incoming.y,y:incoming.x};
 const lateral=(receiver.x-meeting.x)*side.x+(receiver.y-meeting.y)*side.y;
 const towards=direction.x*side.x+direction.y*side.y;
 // Stand on the side away from the wanted direction; when both are equal
 // keep the side the receiver is already on.
 const sign=Math.abs(towards)>.25?-Math.sign(towards):lateral<0?-1:1;
 let x=direction.x-incoming.x,y=direction.y-incoming.y;
 const across=x*-side.x*sign+y*-side.y*sign,back=-(x*incoming.x+y*incoming.y);
 // Same-way balls leave no bisector: blend continuously into "beside".
 const w=Math.max(across,1-Math.max(0,back));
 const open=unit(-side.x*sign*w-incoming.x*Math.max(0,back),-side.y*sign*w-incoming.y*Math.max(0,back));
 return Object.freeze({ballSide:Object.freeze(open),
  target:Object.freeze({x:meeting.x-open.x*OPEN_RECEIVING_REACH_M,y:meeting.y-open.y*OPEN_RECEIVING_REACH_M})});
}

// A ball leaving along `direction` must not cross the player's own legs.
export function clearsOwnLegs(ballFromPlayer,direction){
 const along=ballFromPlayer.x*direction.x+ballFromPlayer.y*direction.y;
 return along>=0||Math.abs(ballFromPlayer.x*direction.y-ballFromPlayer.y*direction.x)>=OWN_LEG_CLEARANCE_M;
}

// First-touch quality stays full while the ball is within this angle of the
// facing, so the receiver may open up to it without losing control quality.
export const OPEN_RECEIVING_FACING_RAD=Math.PI/4;
// Point to look at while waiting: the ball, opened towards the wanted
// direction. Turning itself stays bounded by the ordinary turn rate.
export function openReceivingFacingPoint({receiver,ball,direction}={}){
 if(![receiver?.x,receiver?.y,ball?.x,ball?.y,direction?.x,direction?.y].every(finite))
  throw new TypeError('Finite receiving facing geometry required');
 const toBall=Math.atan2(ball.y-receiver.y,ball.x-receiver.x),wanted=Math.atan2(direction.y,direction.x);
 let turn=Math.atan2(Math.sin(wanted-toBall),Math.cos(wanted-toBall));
 // Straight behind: open to the side already closest to the current facing.
 if(Math.PI-Math.abs(turn)<.2&&finite(receiver.facingRad)){
  const now=Math.sin(receiver.facingRad-toBall);
  if(Math.abs(now)>1e-6)turn=Math.sign(now)*Math.abs(turn);
 }
 const angle=toBall+Math.max(-OPEN_RECEIVING_FACING_RAD,Math.min(OPEN_RECEIVING_FACING_RAD,turn));
 return Object.freeze({x:receiver.x+Math.cos(angle),y:receiver.y+Math.sin(angle)});
}
// Standing point for a foot control in the air. The raised foot still reaches
// the predicted drop. A ball arriving from behind is awaited beside its line,
// because the body would otherwise stop it on the wrong side.
export const OPEN_AERIAL_STANCE_M=0.48;
export function planOpenAerialStance({drop,ballVelocity,direction}){
 const speed=Math.hypot(ballVelocity.x,ballVelocity.y);
 const line=speed>1?{x:ballVelocity.x/speed,y:ballVelocity.y/speed}:null;
 let away={x:-direction.x,y:-direction.y};
 if(line&&direction.x*line.x+direction.y*line.y>0){
  const side=away.x*-line.y+away.y*line.x>=0?1:-1;
  away={x:-line.y*side,y:line.x*side};
 }
 return Object.freeze({x:drop.x+away.x*OPEN_AERIAL_STANCE_M,y:drop.y+away.y*OPEN_AERIAL_STANCE_M});
}
// After an aerial control, stay clear while the ball passes beside the body,
// then run behind its drop so the first push can come on the low bounces.
// With open space the run follows the ball's own travel, instead of circling
// round it; near an opponent only a ball already going the wanted way counts.
// Movement only: the push itself still needs a real shoe contact.
const DROP_PASSED_M=0,DROP_MIN_SPEED_MPS=0.2,DROP_LOW_M=0.45;
const DROP_LEAD_S=0.30,DROP_FOLLOW_GAP_M=0.59,DROP_HIGH_GAP_M=0.50;
export function planAerialDropFollow({player,ball,velocity,direction:wanted,openSpace=false}){
 const direction=openSpace&&Math.hypot(velocity.x,velocity.y)>DROP_MIN_SPEED_MPS?Object.freeze(unit(velocity.x,velocity.y)):wanted;
 const airborne=ball.z>0.20||ball.z>0.12&&Math.abs(velocity.z)>0.4;
 if(!airborne||ball.z>1.60||velocity.x*direction.x+velocity.y*direction.y<DROP_MIN_SPEED_MPS)return null;
 const dx=ball.x-player.x,dy=ball.y-player.y;
 if(Math.hypot(dx,dy)>1.35)return null;
 const ahead=dx*direction.x+dy*direction.y;
 // Low and already in front: the ordinary carry takes over.
 const beside=Math.abs(dx*direction.y-dy*direction.x);
 if(ball.z<DROP_LOW_M&&ahead>0.25&&beside<0.30)return null;
 // Stay further back while the ball is still at leg height.
 const gap=DROP_FOLLOW_GAP_M+DROP_HIGH_GAP_M*Math.min(1,Math.max(0,(ball.z-.3)/.5));
 const target=ahead<DROP_PASSED_M?{x:player.x,y:player.y}:
  {x:ball.x+velocity.x*DROP_LEAD_S-direction.x*gap,y:ball.y+velocity.y*DROP_LEAD_S-direction.y*gap};
 return Object.freeze({kind:'aerial-approach',target:Object.freeze(target),facingDirection:direction,
  dropFollow:true,decisionOnly:true,officialPossession:false});
}
