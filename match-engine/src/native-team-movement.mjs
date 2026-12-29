// SE-04B.10: live collective movement and goalkeeper geometry.
// Independent of fixture IDs, exercise requests and physical authority.
import {onsideX} from './offside.mjs';
import {attackDirection,validateAttackPolarity} from './match-directions.mjs';
const freeze=Object.freeze;
const bounded=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// A supporter who runs beyond the ball values ground gained towards goal more
// than one who only offers an outlet, and also looks at a deeper run.
const SUPPORT=freeze({forwardWeight:0.30,forwards:freeze([2.5,5,0,-2.5])});
const RUN_BEYOND=freeze({forwardWeight:1.3,forwards:freeze([2.5,5,7.5,0,-2.5])});
// Two supporters share the work: one stays near to receive, the other goes
// wide or deep. Each keeps clear of the ball and of the space already taken.
const SUPPORT_ROLES=freeze({
 near:freeze({forwardWeight:0.45,forwards:freeze([0,2.5,-2.5,5]),widths:freeze([4.5,7]),idealM:6,spacingM:5}),
 far:freeze({forwardWeight:1.3,forwards:freeze([5,7.5,2.5,10]),widths:freeze([7,10,13]),idealM:11,spacingM:5}),
 // In a full team the rest hold their places, so whoever comes to receive can
 // stay a proper passing distance away instead of crowding the ball.
 link:freeze({forwardWeight:0.45,forwards:freeze([0,4,-2.5,8]),widths:freeze([8,11,14]),idealM:11,spacingM:8})
});
export function planNativeSupport({player,ball,opponents,reserved=[],attackPolarity=1,runBeyond=false,role=null,onsideLimit=Infinity}){
 validateAttackPolarity(attackPolarity);
 if(!player||!['home','away'].includes(player.team)||!Array.isArray(opponents)||!Array.isArray(reserved)||!reserved.every(p=>[p.x,p.y].every(Number.isFinite))||
    ![player.x,player.y,ball?.x,ball?.y].every(Number.isFinite)||
    !opponents.every(p=>p.team!==player.team&&[p.x,p.y].every(Number.isFinite)))
  throw new TypeError('Live teammate support geometry required');
 const dir=attackDirection(player.team,attackPolarity);
 const lateral=Math.abs(player.y-ball.y)>0.1?Math.sign(player.y-ball.y):ball.y>=0?-1:1;
 const run=role?SUPPORT_ROLES[role]:runBeyond?RUN_BEYOND:SUPPORT;
 const spacing=run.spacingM??1.8,ideal=run.idealM??7;
 const candidates=[];
 const evaluate=(x,y)=>{
  x=onsideX(bounded(x,-51.99,51.99),dir,onsideLimit);y=bounded(y,-33.49,33.49);
  const dx=x-ball.x,dy=y-ball.y,d=Math.hypot(dx,dy),forward=dir*dx;
  if(d<3||d>25||forward< -3||reserved.some(p=>Math.hypot(p.x-x,p.y-y)<spacing))return;
  const lane=Math.min(150,...opponents.map(p=>{
   const u=bounded(((p.x-ball.x)*dx+(p.y-ball.y)*dy)/(d*d),0,1);
   return Math.hypot(p.x-ball.x-u*dx,p.y-ball.y-u*dy);
  }));
  const separation=Math.min(150,...opponents.map(p=>Math.hypot(p.x-x,p.y-y)));
  const travel=Math.hypot(x-player.x,y-player.y);
  const safe=lane>=1.9&&separation>=1.6;
  const score=Math.min(lane,8)*1.2+Math.min(separation,8)*0.65+Math.min(forward,8)*run.forwardWeight-travel*0.8-Math.abs(d-ideal)*0.12;
  candidates.push({x,y,lane,separation,travel,safe,score});
 };
 // Prefer holding an already useful position; otherwise compare both
 // lateral sides, forward and short backward support, including near lines.
 evaluate(player.x,player.y);
 for(const forward of run.forwards)for(const width of run.widths??[4.5,7])for(const side of [lateral,-lateral])
  evaluate(ball.x+dir*forward,ball.y+side*width);
 candidates.sort((a,b)=>Number(b.safe)-Number(a.safe)||b.score-a.score||a.travel-b.travel);
 const best=candidates[0];
 if(!best)return freeze({target:freeze({x:onsideX(player.x,dir,onsideLimit),y:player.y}),safeLane:false,decisionOnly:true,officialPossession:false});
 return freeze({target:freeze({x:best.x,y:best.y}),safeLane:best.safe,laneClearanceM:best.lane,
  opponentGapM:best.separation,decisionOnly:true,officialPossession:false});
}

export function planNativeDefense({player,ball,velocity,opponents,owner,primary=true,reserved=[],coveredReceivers=[],attackPolarity=1,contestRestingBall=false}){
 validateAttackPolarity(attackPolarity);
 if(!player||!owner||owner.team===player.team||!Array.isArray(opponents)||
    !opponents.some(p=>p.id===owner.id)||!['home','away'].includes(player.team)||
    ![player.x,player.y,owner.x,owner.y,ball?.x,ball?.y,velocity?.x,velocity?.y].every(Number.isFinite))
  throw new TypeError('Live opposing control required');
 const dir=attackDirection(player.team,attackPolarity),goalX=-dir*52.5;
 const bx=bounded(ball.x+velocity.x*0.15,-51.75,51.75),by=bounded(ball.y+velocity.y*0.15,-33.25,33.25);
 const dx=goalX-bx,dy=-by,d=Math.max(0.01,Math.hypot(dx,dy));
 const gx=dx/d,gy=dy/d;
 const receiver=opponents.filter(p=>p.id!==owner.id&&p.role!=='goalkeeper'&&!coveredReceivers.includes(p.id))
  .sort((a,b)=>Math.hypot(a.x-goalX,a.y)-Math.hypot(b.x-goalX,b.y)||a.y-b.y||attackPolarity*(a.x-b.x))[0];
 const target=(x,y)=>freeze({x:bounded(x,-51.99,51.99),y:bounded(y,-33.49,33.49)});
 if(!primary){
  // If a second opponent is available, cover the actual passing lane.
  // Otherwise screen behind the pressing teammate, away from his feet.
  const lateral=Math.abs(player.y-by)>0.1?Math.sign(player.y-by):by>=0?-1:1;
  const preferred=receiver?target(bx+(receiver.x-bx)*0.65,by+(receiver.y-by)*0.65):
   target(bx+gx*3.0,by+gy*3.0+lateral*2.2);
  const candidates=[preferred];
  for(const depth of [3,5,7,9])for(const width of [2.2,4.4,6.6,8.8])for(const side of [lateral,-lateral])candidates.push(target(bx+gx*depth,by+gy*depth+side*width));
  const covered=candidates.find(c=>reserved.every(p=>Math.hypot(p.x-c.x,p.y-c.y)>=1.8))??target(player.x,player.y);
  return freeze({kind:'cover-pass',target:covered,...(receiver&&covered===preferred?{coveredReceiverId:receiver.id}:{}),decisionOnly:true,officialPossession:false});
 }
 const gap=Math.hypot(player.x-ball.x,player.y-ball.y);
 const goalSide=(player.x-bx)*gx+(player.y-by)*gy;
 // Never chase through the carrier's body simply to get to the ball.
 // Close down when already goal-side and near; otherwise regain shape.
 const close=goalSide>=-0.15&&gap<=1.8;
 // A ball left at rest within reach is there to be won. Standing off it would
 // leave both players waiting; the defender steps in for a real contact,
 // unless the carrier is nearer or has his body in the way.
 if(contestRestingBall&&close&&isRestingGroundBall(ball,velocity)&&!bodyScreensBall(owner,player,ball)){
  const back=nativeLooseBallYieldTarget(player,owner,ball);
  if(back)return freeze({kind:'press-ball',target:target(back.x,back.y),mode:'contain',decisionOnly:true,officialPossession:false});
  if(gap<=Math.hypot(owner.x-ball.x,owner.y-ball.y)&&gap>0.05)
   return freeze({kind:'press-ball',target:target(ball.x+(ball.x-player.x)/gap*0.25,ball.y+(ball.y-player.y)/gap*0.25),
    mode:'close-down',decisionOnly:true,officialPossession:false});
 }
 const standOff=close?0.40:1.15;
 const shade=receiver?bounded((receiver.y-by)*0.10,-0.40,0.40):0;
 return freeze({kind:'press-ball',target:target(bx+gx*standOff,by+gy*standOff+(close?0:shade)),
  mode:close?'close-down':'contain',decisionOnly:true,officialPossession:false});
}

// A ball on the ground that has all but stopped: nobody is playing it.
const RESTING_BALL_SPEED_MPS=0.6;
export const isRestingGroundBall=(ball,velocity)=>!(ball.z>LOOSE_BALL_GROUND_HEIGHT_M)&&
 Math.hypot(velocity.x,velocity.y)<=RESTING_BALL_SPEED_MPS;
// The holder stands between the ball and the opponent.
export function bodyScreensBall(holder,opponent,ball){
 const dx=opponent.x-ball.x,dy=opponent.y-ball.y,gap=Math.hypot(dx,dy);
 if(gap<0.15)return false;
 const ax=holder.x-ball.x,ay=holder.y-ball.y,along=(ax*dx+ay*dy)/gap;
 return along>=0.12&&along<gap&&Math.abs(ax*dy-ay*dx)/gap<=0.35;
}

// Closer than this the ball is under the body, out of reach of either boot; a
// step to the side, across the line to the opponent, puts it back in front.
const UNDER_BODY_M=0.20,BOOT_CLEARANCE_M=0.36;
export function nativeStepOffBallTarget(player,opponent,ball){
 const px=player.x-ball.x,py=player.y-ball.y,ballGap=Math.hypot(px,py);
 const ox=opponent.x-ball.x,oy=opponent.y-ball.y,pressureGap=Math.hypot(ox,oy);
 if(pressureGap<0.15)return null;
 const steppingOff=px*(player.vx??0)+py*(player.vy??0)>0;
 if(!(ballGap<UNDER_BODY_M||ballGap<BOOT_CLEARANCE_M&&steppingOff))return null;
 const away={x:-ox/pressureGap,y:-oy/pressureGap};
 const side=-px*away.y+py*away.x>=0?1:-1;
 const beside=s=>({x:ball.x-away.y*s*0.5,y:ball.y+away.x*s*0.5});
 // By a line one side can be off the pitch: a step there would end back on
 // the ball. Then he takes the other side or, in a corner, steps infield.
 const inward=Math.max(0.01,Math.hypot(ball.x,ball.y));
 const roomy=t=>Math.hypot(bounded(t.x,-51.99,51.99)-ball.x,bounded(t.y,-33.49,33.49)-ball.y)>=BOOT_CLEARANCE_M;
 return freeze([beside(side),beside(-side)].find(roomy)??{x:ball.x*(1-0.5/inward),y:ball.y*(1-0.5/inward)});
}

// A ball resting on a line is in play but further out than a body normally goes.
// The player going to it may stand on the line, just near enough to use a boot.
// Beside a goal post there is no room for a body, so the usual limit stays.
// In a corner both distances add up, so he may come closer along each line.
const LINE_BALL_STANCE_M=0.25;
export function nativeLineBallBodyLimits(player,ball){
 const byPost=Math.abs(Math.abs(player.y)-3.66)<0.44,bx=Math.abs(ball.x),by=Math.abs(ball.y);
 const diagonal=LINE_BALL_STANCE_M*Math.SQRT1_2;
 const stance=bx-diagonal>51.99&&by-diagonal>33.49?diagonal:LINE_BALL_STANCE_M;
 const maxX=byPost?51.99:bounded(bx-stance,51.99,52.5);
 const maxY=bounded(by-stance,33.49,34);
 // Even without extra ground he turns to a ball lying past his usual limit.
 return !byPost&&bx>51.99||by>33.49?freeze({maxX,maxY}):null;
}

// Beside a line there may be no ground to run up from: kept on the pitch, that
// target would leave him standing over the ball, or stopped short of it because
// the way round behind it lies outside.
const CUT_RUN_UP_M=0.2;
export const hasRoomBesideBall=(target,ball)=>{
 const x=bounded(target.x,-51.99,51.99),y=bounded(target.y,-33.49,33.49);
 const outside=Math.hypot(x-target.x,y-target.y);
 return outside===0||Math.hypot(x-ball.x,y-ball.y)>=UNDER_BODY_M&&outside<CUT_RUN_UP_M;
};

// Two opponents chest to chest with a loose ball between them cannot both
// reach it. The one farther from the ball eases back to a containing stance,
// leaving room for a real touch by the nearer one. Movement only. A ball in
// the air is contested by jumping, so nobody gives way under it.
const LOOSE_BALL_CONTEST_GAP_M=1.15,LOOSE_BALL_CONTAIN_M=1.0,LOOSE_BALL_GROUND_HEIGHT_M=0.5;
export function nativeLooseBallYieldTarget(player,rival,ball){
 if(!player||!rival||ball.z>LOOSE_BALL_GROUND_HEIGHT_M)return null;
 const px=player.x-ball.x,py=player.y-ball.y,rx=rival.x-ball.x,ry=rival.y-ball.y;
 const own=Math.hypot(px,py),other=Math.hypot(rx,ry);
 if(Math.hypot(player.x-rival.x,player.y-rival.y)>LOOSE_BALL_CONTEST_GAP_M||own<0.05||
    px*rx+py*ry>-0.5*own*other||own<other||own===other&&player.id<rival.id)return null;
 return Object.freeze({x:ball.x+px/own*LOOSE_BALL_CONTAIN_M,y:ball.y+py/own*LOOSE_BALL_CONTAIN_M});
}

// A free ball lying between a player and his own goal is not chased from
// behind, which only drives it towards that goal: he goes round it and meets it
// from his own side, already facing the way he plays. Movement only.
const GOAL_SIDE=freeze({reachM:3,behindM:0.62,clearM:0.62,leadS:0.22,slackM:0.6});
export function nativeGoalSideBallTarget(player,ball,velocity,dir,rival=null){
 const speed=Math.hypot(velocity.x,velocity.y);
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 if(ball.z>LOOSE_BALL_GROUND_HEIGHT_M||gap>GOAL_SIDE.reachM||gap<0.05)return null;
 // Side on or already behind the ball: the ordinary approach serves.
 if(dx*dir>-0.12)return null;
 // Somebody else would get there during the detour: challenge at once.
 if(rival&&Math.hypot(rival.x-ball.x,rival.y-ball.y)<gap+GOAL_SIDE.slackM)return null;
 const away=velocity.x*-dir;
 const lead=GOAL_SIDE.leadS+(away>0?Math.min(0.35,away*0.05):0);
 const x=ball.x+velocity.x*lead,y=ball.y+velocity.y*lead;
 // Keep to the side he is already on, the inner one when straight behind.
 const lateral=player.y-ball.y,side=Math.abs(lateral)>0.08?Math.sign(lateral):ball.y>0?-1:1;
 const clear=Math.abs(lateral)>=GOAL_SIDE.clearM*0.75;
 return freeze({x:x-dir*(clear||speed>1?GOAL_SIDE.behindM:0),y:y+side*GOAL_SIDE.clearM});
}

// His own last touch has rolled away from him towards his own goal: trotting
// after it at its own pace never wins it back, so he runs round it instead.
const BALL_AWAY=freeze({gapM:0.7,rollingMps:0.6});
export function nativeBallRollsHomeward(player,ball,velocity,dir){
 return ball.z<=LOOSE_BALL_GROUND_HEIGHT_M&&(ball.x-player.x)*dir<-0.12&&velocity.x*dir<-BALL_AWAY.rollingMps&&
  Math.hypot(ball.x-player.x,ball.y-player.y)>BALL_AWAY.gapM;
}

// Chasing a loose ball that runs towards his own goal, he does not sprint down
// its line, where he would only run into it from behind: he comes up alongside,
// on the side he is already on, and gets ahead of it.
export function nativeAlongsideBallPoint(player,ball,velocity,point,dir){
 const speed=Math.hypot(velocity.x,velocity.y);
 if(!nativeBallRollsHomeward(player,ball,velocity,dir))return point;
 const nx=-velocity.y/speed,ny=velocity.x/speed,across=(player.x-ball.x)*nx+(player.y-ball.y)*ny;
 const side=Math.abs(across)>0.08?Math.sign(across):ball.y*ny>0?-1:1;
 return freeze({x:point.x+ny*GOAL_SIDE.behindM+side*nx*GOAL_SIDE.clearM,y:point.y-nx*GOAL_SIDE.behindM+side*ny*GOAL_SIDE.clearM});
}

// A free ball rolling at a player is met, never escorted: aiming at where it
// is going makes him back away in front of it at its own pace.
const MEET_BALL=freeze({reachM:1.6,rollingMps:0.35,laneM:0.5,brakeS:0.25});
export function nativeMeetBallTarget(player,ball,velocity){
 const speed=Math.hypot(velocity.x,velocity.y),px=player.x-ball.x,py=player.y-ball.y;
 if(ball.z>LOOSE_BALL_GROUND_HEIGHT_M||speed<MEET_BALL.rollingMps||Math.hypot(px,py)>MEET_BALL.reachM)return null;
 const along=(px*velocity.x+py*velocity.y)/speed,across=Math.abs(px*velocity.y-py*velocity.x)/speed;
 if(along<=0.05||across>MEET_BALL.laneM)return null;
 // Half way back along its path: he steps across into the line as he comes,
 // braking his sideways run in time not to slide past the line.
 const nx=-velocity.y/speed,ny=velocity.x/speed,slide=((player.vx??0)*nx+(player.vy??0)*ny)*MEET_BALL.brakeS;
 return freeze({x:ball.x+velocity.x/speed*along/2-nx*slide,y:ball.y+velocity.y/speed*along/2-ny*slide});
}

// A ball pushed along by the foot never leaves it, so it can never be played.
// While he is not gaining on it he checks his stride until it has rolled
// clear, then meets it with a new touch.
const CHECK_STRIDE=freeze({reachM:0.6,underBodyM:0.22,rollingMps:0.6,gainingMps:0.3});
export function nativeCheckStrideTarget(player,ball,velocity){
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy),speed=Math.hypot(velocity.x,velocity.y);
 if(ball.z>LOOSE_BALL_GROUND_HEIGHT_M||gap>CHECK_STRIDE.reachM||gap<1e-6||speed<CHECK_STRIDE.rollingMps)return null;
 // Running over it, at its own pace, his feet cannot reach it either.
 if(gap<CHECK_STRIDE.underBodyM&&((player.vx??0)*velocity.x+(player.vy??0)*velocity.y)/speed>speed*0.6)
  return freeze({x:player.x,y:player.y});
 if(dx*velocity.x+dy*velocity.y<=0)return null;
 const gaining=(((player.vx??0)-velocity.x)*dx+((player.vy??0)-velocity.y)*dy)/gap;
 return gaining<=CHECK_STRIDE.gainingMps?freeze({x:player.x,y:player.y}):null;
}

// The supporter already further forward, or wider at the same height, goes on
// running away from the ball; everyone else stays near it.
export function nativeSupportRoles(supporters,ball,dir){
 const away=p=>dir*(p.x-ball.x)+0.5*Math.abs(p.y-ball.y);
 const far=[...supporters].sort((a,b)=>away(b)-away(a)||a.y-b.y)[0];
 return freeze(Object.fromEntries(supporters.map(p=>[p.id,p===far?'far':'near'])));
}
// Each defender away from the ball takes one opponent: goal side of him and a
// little towards the ball, near enough to challenge when the pass arrives.
const MARKING=freeze({goalSideM:2,ballSideM:0.5,leadSeconds:0.25});
export function planNativeMarking({markers,opponents,ball,attackPolarity=1}){
 validateAttackPolarity(attackPolarity);
 const plans={},free=[...markers];
 const goalX=markers.length?-attackDirection(markers[0].team,attackPolarity)*52.5:0;
 const danger=[...opponents].sort((a,b)=>Math.hypot(a.x-goalX,a.y)-Math.hypot(b.x-goalX,b.y)||a.y-b.y);
 for(const opponent of danger){
  if(!free.length)break;
  free.sort((a,b)=>Math.hypot(a.x-opponent.x,a.y-opponent.y)-Math.hypot(b.x-opponent.x,b.y-opponent.y)||a.y-b.y);
  const marker=free.shift(),x=opponent.x+(opponent.vx??0)*MARKING.leadSeconds,y=opponent.y+(opponent.vy??0)*MARKING.leadSeconds;
  const toward=(tx,ty)=>{const d=Math.max(0.01,Math.hypot(tx-x,ty-y));return[(tx-x)/d,(ty-y)/d]};
  const [gx,gy]=toward(goalX,0),[bx,by]=toward(ball.x,ball.y);
  plans[marker.id]=freeze({kind:'cover-pass',markedOpponentId:opponent.id,
   target:freeze({x:bounded(x+gx*MARKING.goalSideM+bx*MARKING.ballSideM,-51.99,51.99),y:bounded(y+gy*MARKING.goalSideM+by*MARKING.ballSideM,-33.49,33.49)}),
   decisionOnly:true,officialPossession:false});
 }
 return freeze(plans);
}

// A full team keeps its shape (see team-shape.mjs). With the ball, the two whose
// places are nearest come to receive and one runs in behind; without it, one
// covers the presser and the others guard the zone around their own place. The
// rules know places and distances only, never a formation or a shirt number.
const SHAPE=freeze({receivers:2,runAheadM:16,runReachM:30,runShiftsM:freeze([0,-4,4,-8,8]),spacingM:8,coverM:6,coverSideM:2.5,
 zoneM:9,goalSideM:1.6,leashM:7});
function planForwardRun({player,place,ball,dir,opponents,reserved,onsideLimit}){
 const x=onsideX(bounded(dir*(Math.max(dir*place.x,dir*ball.x+SHAPE.runAheadM)),-46,46),dir,onsideLimit);
 const options=SHAPE.runShiftsM.map(shift=>{
  const y=bounded(place.y+shift,-32,32),room=Math.min(12,...opponents.map(p=>Math.hypot(p.x-x,p.y-y)));
  const crowd=Math.min(SHAPE.spacingM,...reserved.map(p=>Math.hypot(p.x-x,p.y-y)));
  return {x,y,score:room+crowd-Math.abs(shift)*0.5-Math.abs(y-player.y)*0.3};
 });
 const best=options.reduce((a,b)=>b.score>a.score+1e-9?b:a);
 return freeze({x:best.x,y:best.y});
}
function planShapedTeammates({others,runnerTarget,places,ball,attacking,opposition,dir,attackPolarity,onsideLimit=Infinity}){
 const result={},give=(p,kind,x,y,extra={})=>{result[p.id]=freeze({kind,
  target:freeze({x:bounded(x,-51.99,51.99),y:bounded(y,-33.49,33.49)}),...extra,decisionOnly:true,officialPossession:false});};
 const reserved=runnerTarget?[runnerTarget]:[];
 const placeGap=p=>Math.hypot(places[p.id].x-ball.x,places[p.id].y-ball.y);
 const nearby=[...others].sort((a,b)=>placeGap(a)-placeGap(b)||places[a.id].y-places[b.id].y);
 const placed=new Set();
 if(attacking){
  for(const p of nearby.slice(0,SHAPE.receivers)){
   const support=planNativeSupport({player:p,ball,opponents:opposition,reserved,attackPolarity,role:'link',onsideLimit});
   give(p,'support-run',support.target.x,support.target.y,{support});placed.add(p.id);reserved.push(support.target);
  }
  const ahead=nearby.filter(p=>!placed.has(p.id)&&placeGap(p)<=SHAPE.runReachM)
   .sort((a,b)=>dir*(places[b.id].x-places[a.id].x)||placeGap(a)-placeGap(b))[0];
  if(ahead){
   const rest=others.filter(p=>p!==ahead&&!placed.has(p.id)).map(p=>places[p.id]);
   const run=planForwardRun({player:ahead,place:places[ahead.id],ball,dir,opponents:opposition,reserved:[...reserved,...rest],onsideLimit});
   give(ahead,'support-run',run.x,run.y);placed.add(ahead.id);
  }
  for(const p of others)if(!placed.has(p.id))give(p,'support-run',onsideX(places[p.id].x,dir,onsideLimit),places[p.id].y);
  return result;
 }
 const goal={x:-dir*52.5,y:0},toward=(from,to)=>{const d=Math.max(0.01,Math.hypot(to.x-from.x,to.y-from.y));return{x:(to.x-from.x)/d,y:(to.y-from.y)/d};};
 const cover=nearby[0];
 if(cover){
  const g=toward(ball,goal),side=Math.sign(places[cover.id].y-ball.y)||1;
  give(cover,'cover-pass',ball.x+g.x*SHAPE.coverM,ball.y+g.y*SHAPE.coverM+side*SHAPE.coverSideM);placed.add(cover.id);
 }
 // Each zone takes the opponent nearest to it, one each, never far from home.
 const zones=others.filter(p=>!placed.has(p.id)),pairs=[];
 for(const p of zones)for(const q of opposition)if(q.role!=='goalkeeper'&&Math.hypot(q.x-ball.x,q.y-ball.y)>2.5){
  const d=Math.hypot(places[p.id].x-q.x,places[p.id].y-q.y);if(d<=SHAPE.zoneM)pairs.push({p,q,d});
 }
 pairs.sort((a,b)=>a.d-b.d||a.p.y-b.p.y||a.q.y-b.q.y);
 const marked=new Set();
 for(const {p,q} of pairs){
  if(placed.has(p.id)||marked.has(q.id))continue;
  const place=places[p.id],g=toward(q,goal);
  // The last line stays level: it shifts across to a man, not back with him.
  const x=place.lastLine?place.x:q.x+g.x*SHAPE.goalSideM,y=q.y+g.y*SHAPE.goalSideM;
  const dx=x-place.x,dy=y-place.y,d=Math.hypot(dx,dy),k=d>SHAPE.leashM?SHAPE.leashM/d:1;
  give(p,'cover-pass',place.x+dx*k,place.y+dy*k,{markedOpponentId:q.id});placed.add(p.id);marked.add(q.id);
 }
 for(const p of zones)if(!placed.has(p.id))give(p,'cover-pass',places[p.id].x,places[p.id].y);
 return result;
}

// Full match: run to where a loose ball will be, not to where it is now. The
// first point of its roll that this player can reach in time, from his present
// speed and the shared running capacity. A forecast for his legs only.
const BALL_MEETING=freeze({rollDecelerationMps2:.8,accelerationMps2:3.9,maxSpeedMps:7.4,stepS:.1,horizonS:4.5,nearM:1.4,slowMps:.8});
export function nativeBallMeeting(player,ball,velocity){
 const {rollDecelerationMps2:drag,accelerationMps2:pull,maxSpeedMps:top}=BALL_MEETING;
 const speed=Math.hypot(velocity.x,velocity.y),ux=speed>1e-6?velocity.x/speed:0,uy=speed>1e-6?velocity.y/speed:0;
 let point=null;
 for(let k=0;k<=Math.round(BALL_MEETING.horizonS/BALL_MEETING.stepS);k++){
  const t=k*BALL_MEETING.stepS,roll=Math.min(t,speed/drag),d=speed*roll-drag*roll*roll/2;
  const next={x:ball.x+ux*d,y:ball.y+uy*d};
  if(Math.abs(next.x)>52.5||Math.abs(next.y)>34)break;
  point=next;
  const dx=point.x-player.x,dy=point.y-player.y,gap=Math.max(0,Math.hypot(dx,dy)-.45);
  const start=gap>0?bounded(((player.vx??0)*dx+(player.vy??0)*dy)/Math.hypot(dx,dy),-top,top):0;
  const rise=(top-start)/pull,risen=start*rise+pull*rise*rise/2;
  const need=gap===0?0:gap<=risen?(Math.sqrt(start*start+2*pull*gap)-start)/pull:rise+(gap-risen)/top;
  if(need<=t)return freeze({point:freeze(point),seconds:t,reachable:true});
 }
 return freeze({point:freeze(point??{x:ball.x,y:ball.y}),seconds:BALL_MEETING.horizonS+Math.hypot((point??ball).x-player.x,(point??ball).y-player.y)/top,reachable:false});
}
export function planNativeFootballMovement(players,ball,velocity,control=null,goalkeepers=[],attackPolarity=1,{contestRestingBall=false,runsBeyond=[],marksOpponents=[],onside=null,shape=null}={}){
 validateAttackPolarity(attackPolarity);
 if(!Array.isArray(players)||players.length<1||players.length>22||
    new Set(players.map(p=>p.id)).size!==players.length||
    !players.every(p=>['home','away'].includes(p.team)&&[p.x,p.y].every(Number.isFinite))||
    ![ball?.x,ball?.y,velocity?.x,velocity?.y].every(Number.isFinite)||!Array.isArray(goalkeepers)||
    !goalkeepers.every(p=>['home','away'].includes(p.team)&&[p.x,p.y].every(Number.isFinite)))
  throw new TypeError('Live physical outfield participants required');
 // A ball straddling a line is still in play. Aiming short of it would turn a
 // player who is already there back infield, with the ball out of his reach.
 const edgeX=contestRestingBall?52.61:51.75,edgeY=contestRestingBall?34.11:33.25;
 const bx=bounded(ball.x+velocity.x*0.18,-edgeX,edgeX);
 const by=bounded(ball.y+velocity.y*0.18,-edgeY,edgeY);
 const target=(x,y)=>freeze({x:bounded(x,-51.99,51.99),y:bounded(y,-33.49,33.49)});
 const gap=p=>Math.hypot(p.x-bx,p.y-by);
 const result={};
 for(const team of ['home','away']){
  const meetings=shape&&control?.kind!=='controlled'&&Math.hypot(velocity.x,velocity.y)>BALL_MEETING.slowMps?
   new Map(players.filter(p=>p.team===team).map(p=>[p.id,nativeBallMeeting(p,ball,velocity)])):null;
  const own=players.filter(p=>p.team===team).sort((p,q)=>(meetings?meetings.get(p.id).seconds-meetings.get(q.id).seconds:0)||gap(p)-gap(q)||p.y-q.y||attackPolarity*(p.x-q.x));
  if(!own.length)continue;
  const rival=players.filter(p=>p.team!==team).sort((p,q)=>gap(p)-gap(q))[0];
  const owner=control?.kind==='controlled'?players.find(p=>p.id===control.playerId):null;
  const runner=own.find(p=>p.id===owner?.id)??own[0],dir=attackDirection(team,attackPolarity);
  const rivalNear=owner?owner.team!==team:!!rival&&gap(rival)<=1.15&&gap(rival)+0.15<gap(runner);
  // A free ball that has stopped under the runner's body is stepped off first.
  const restingBall=!owner&&contestRestingBall&&isRestingGroundBall(ball,velocity);
  // Whoever already has the ball may reach it on a line too.
  const bodyLimits=contestRestingBall&&(!owner||owner.id===runner.id)&&isRestingGroundBall(ball,velocity)?nativeLineBallBodyLimits(runner,ball):null;
  const reach=(x,y)=>bodyLimits?freeze({x:bounded(x,-bodyLimits.maxX,bodyLimits.maxX),y:bounded(y,-bodyLimits.maxY,bodyLimits.maxY)}):target(x,y);
  const stepOff=restingBall?
   nativeStepOffBallTarget(runner,rival??{x:ball.x-dir,y:ball.y},ball):null;
  // The keeper has it in his keeping: his own team opens up, nobody runs to him.
  const keeperHolds=!!shape&&control?.kind==='controlled'&&goalkeepers.some(p=>p.id===control.playerId&&p.team===team);
  if(keeperHolds){Object.assign(result,planShapedTeammates({others:own,runnerTarget:null,places:shape.places,ball,attacking:true,dir,attackPolarity,
   opposition:[...players,...goalkeepers].filter(q=>q.team!==team),...(onside?{onsideLimit:onside[team]}:{})}));continue;}
  // In the other keeper's hands it cannot be won: drop off into the shape.
  if(shape&&control?.keeperHold&&!own.some(p=>p.id===owner?.id)){Object.assign(result,planShapedTeammates({others:own,runnerTarget:null,places:shape.places,ball,attacking:false,dir,attackPolarity,
   opposition:[...players,...goalkeepers].filter(q=>q.team!==team),...(onside?{onsideLimit:onside[team]}:{})}));continue;}
  const homeward=!!shape&&owner?.id===runner.id&&nativeBallRollsHomeward(runner,ball,velocity,dir);
  const yieldTarget=homeward?nativeGoalSideBallTarget(runner,ball,velocity,dir,rival):owner?null:stepOff??(shape?nativeCheckStrideTarget(runner,ball,velocity):null)??nativeLooseBallYieldTarget(runner,rival,ball)??
   (shape?nativeGoalSideBallTarget(runner,ball,velocity,dir,rival)??nativeMeetBallTarget(runner,ball,velocity):null);
  const path=gap(runner)>BALL_MEETING.nearM?meetings?.get(runner.id).point:null;
  const meeting=path&&shape&&!owner?nativeAlongsideBallPoint(runner,ball,velocity,path,dir):path;
  const dx=bx-runner.x,dy=by-runner.y,d=Math.hypot(dx,dy);
  const tx=d>0.05?dx/d:dir,ty=d>0.05?dy/d:0;
  const opposition=[...players,...goalkeepers].filter(q=>q.team!==team);
  const defending=owner&&owner.team!==team;
  result[runner.id]=defending?planNativeDefense({player:runner,ball,velocity,opponents:opposition,owner,attackPolarity,contestRestingBall}):freeze({kind:owner?.id===runner.id?'carry-ball':rivalNear?'press-ball':'approach-ball',
   target:meeting?(meeting===path?target:reach)(meeting.x,meeting.y):yieldTarget?reach(yieldTarget.x,yieldTarget.y):reach(bx+0.25*tx,by+0.25*ty),...(bodyLimits?{bodyLimits}:{}),decisionOnly:true,officialPossession:false});
  if(shape){
   Object.assign(result,planShapedTeammates({others:own.filter(p=>p.id!==runner.id),runnerTarget:result[runner.id].target,places:shape.places,ball,
    attacking:shape.possessionTeam===team,opposition,dir,attackPolarity,...(onside?{onsideLimit:onside[team]}:{})}));
   continue;
  }
  const reserved=[result[runner.id].target],coveredReceivers=[];
  const others=own.filter(p=>p.id!==runner.id),opposing=players.filter(p=>p.team!==team);
  // In a group of three or more the players off the ball share out the roles.
  // The opponent on the ball belongs to the runner; the others are marked.
  const onBall=(owner&&owner.team!==team?owner:rival)?.id;
  const marking=others.length>1&&owner?.team!==team&&others.every(p=>marksOpponents.includes(p.id))?
   planNativeMarking({markers:others,opponents:opposing.filter(p=>p.id!==onBall),ball,attackPolarity}):{};
  const roles=others.length>1&&!defending&&others.every(p=>runsBeyond.includes(p.id))?nativeSupportRoles(others,ball,dir):null;
  for(const p of roles?[...others].sort((a,b)=>(roles[a.id]==='far')-(roles[b.id]==='far')):others){
   if(marking[p.id]){result[p.id]=marking[p.id];reserved.push(result[p.id].target);continue}
   if(roles){
    const support=planNativeSupport({player:p,ball,opponents:opposition,reserved,attackPolarity,role:roles[p.id],...(onside?{onsideLimit:onside[team]}:{})});
    result[p.id]=freeze({kind:'support-run',target:support.target,support,decisionOnly:true,officialPossession:false});
    reserved.push(result[p.id].target);continue;
   }
   if(defending){
    result[p.id]=planNativeDefense({player:p,ball,velocity,opponents:opposition,owner,primary:false,reserved,coveredReceivers,attackPolarity});
    reserved.push(result[p.id].target);
    if(result[p.id].coveredReceiverId)coveredReceivers.push(result[p.id].coveredReceiverId);
    continue;
   }
   const lateral=Math.abs(p.y-by)>0.1?Math.sign(p.y-by):by>=0?-1:1;
   // Defensive cover stays separate; attacking support searches open
   // lanes against all physically active opponents, including the keeper.
   const support=rivalNear?null:planNativeSupport({player:p,ball,opponents:opposition,reserved:own.length>2?reserved:[],attackPolarity,runBeyond:runsBeyond.includes(p.id),...(onside?{onsideLimit:onside[team]}:{})});
   result[p.id]=freeze({kind:rivalNear?'press-ball':'support-run',
    target:support?.target??target(bx-dir*2.5,by+lateral*4.5),
    ...(support?{support}:{}),decisionOnly:true,officialPossession:false});
   reserved.push(result[p.id].target);
  }
 }
 return freeze(result);
}

export const planCollectiveSupport=planNativeSupport;
export const planCollectiveDefense=planNativeDefense;
export const planCollectiveApproaches=planNativeFootballMovement;

export const NATIVE_HIGH_HAND_MAX_Z=2.40;
// Existing glove envelope: 2.65m at 8.5m/s, plus the ball/hand contact margin.
const handReach=seconds=>Math.min(2.65,8.5*seconds)+0.30;
// Can this keeper, with the shared acceleration and running speed, get close
// enough for the hands to arrive with the ball? Decides both which height to
// attack and whether to leave the goal at all.
function keeperRunReaches(keeper,target,handHeight,eta){
 const dx=target.x-keeper.x,dy=target.y-keeper.y,gap=Math.hypot(dx,dy);
 const towards=gap>1e-6?((keeper.vx??0)*dx+(keeper.vy??0)*dy)/gap:0,start=bounded(towards,0,7);
 const dive=Math.min(eta,2.65/8.5),time=eta-dive,accelerating=Math.min(time,(7-start)/9);
 const run=start*accelerating+4.5*accelerating*accelerating+7*(time-accelerating);
 const hands=Math.sqrt(Math.max(0,handReach(dive)**2-(handHeight-0.85)**2));
 // A keeper already running out does not give up over a few centimetres.
 return gap<=run+hands+0.5*start/7;
}
export function planNativeKeeperHighIntercept(keeper,ball,velocity,attackPolarity=1,{running=false}={}){
 if(!keeper||keeper.role!=='goalkeeper'||![keeper.x,keeper.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite)||ball.z<0.30)return null;
 const dir=attackDirection(keeper.team,attackPolarity);
 for(const [height,handHeight] of [[NATIVE_HIGH_HAND_MAX_Z+0.20,NATIVE_HIGH_HAND_MAX_Z],[2.05,2.05]]){
  const disc=velocity.z*velocity.z+19.62*(ball.z-height);
  if(disc<0)continue;
  const eta=(velocity.z+Math.sqrt(disc))/9.81;
  if(!(eta>=0.08&&eta<=2.6))continue;
  const x=ball.x+velocity.x*eta,y=ball.y+velocity.y*eta;
  if(-dir*x<36.2||-dir*x>52.1||Math.abs(y)>19.8)continue;
  if(running){
   if(!keeperRunReaches(keeper,{x:x-dir*0.35,y},handHeight,eta))continue;
  }else{
   const gap=Math.hypot(x-keeper.x,y-keeper.y);
   if(gap>1.4+Math.min(7*eta,Math.hypot(keeper.vx??0,keeper.vy??0)*eta+4.5*eta*eta))continue;
   // Near-term extended reach must fit the existing glove speed and
   // reach envelope; otherwise keep the original lower forecast.
   if(handHeight>2.05&&eta<=0.85&&Math.hypot(x-keeper.x-dir*0.35,y-keeper.y,handHeight-0.85)>handReach(Math.max(6,Math.min(51,Math.round(eta*60)))/60))continue;
  }
  return freeze({point:freeze({x,y,z:handHeight}),ballCentreZ:height,target:freeze({x:bounded(x-dir*0.35,-51.99,51.99),y}),eta,decisionOnly:true,officialPossession:false});
 }
 return null;
}

export function planNativeKeeperCloseDown(keeper,attacker,ball,velocity,attackPolarity=1){
 validateAttackPolarity(attackPolarity);
 if(!keeper||!attacker||!['home','away'].includes(keeper.team)||!['home','away'].includes(attacker.team)||attacker.team===keeper.team||
    ![keeper.x,keeper.y,attacker.x,attacker.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite))return null;
 const dir=-attackDirection(keeper.team,attackPolarity),gap=Math.hypot(ball.x-keeper.x,ball.y-keeper.y);
 if(dir*ball.x<36||dir*ball.x>=52.39||Math.abs(ball.y)>20.16||
    ball.z>0.5||Math.hypot(velocity.x,velocity.y,velocity.z)>6||
    Math.hypot(ball.x-attacker.x,ball.y-attacker.y)>2.2||gap>7)return null;
 const lead=bounded(gap/16,0,0.25);
 const bx=ball.x+velocity.x*lead,by=ball.y+velocity.y*lead;
 // Stay on the goal side until close enough for the physical challenge.
 return freeze({x:bounded(bx+dir*0.65,-51.99,51.99),
  y:bounded(by,-20.16,20.16)});
}

// A goalkeeper with the ball in his hands walks out towards the edge of his
// area, away from his own line and from whoever is closest to him.
const KEEPER_CARRY=Object.freeze({depthM:12.5,stepM:1.6,roomM:4,maxLateralM:14});
export function nativeKeeperCarryTarget(keeper,opponents,attackPolarity=1){
 const dir=attackDirection(keeper.team,attackPolarity),out=Math.max(0,dir*(-dir*(52.5-KEEPER_CARRY.depthM)-keeper.x));
 const rival=[...opponents].sort((a,b)=>Math.hypot(a.x-keeper.x,a.y-keeper.y)-Math.hypot(b.x-keeper.x,b.y-keeper.y))[0];
 const gap=rival?Math.max(0.05,Math.hypot(rival.x-keeper.x,rival.y-keeper.y)):Infinity,push=gap<KEEPER_CARRY.roomM?1-gap/KEEPER_CARRY.roomM:0;
 const dx=dir*Math.min(1,out)+(push?2*push*(keeper.x-rival.x)/gap:0),dy=push?2*push*(keeper.y-rival.y)/gap:0,length=Math.hypot(dx,dy);
 const step=length>1e-6?KEEPER_CARRY.stepM*Math.min(1,length)/length:0;
 const depth=bounded(52.5+dir*(keeper.x+dx*step),3,15.5);
 return freeze({x:-dir*(52.5-depth),y:bounded(keeper.y+dy*step,-KEEPER_CARRY.maxLateralM,KEEPER_CARRY.maxLateralM)});
}
// A high ball coming down on his goal: he goes back to where he can still
// reach it, on his own line at the latest.
const DROPPING_BALL={reachZ:2,barZ:2.7,mouthM:4.6,areaM:7,minSeconds:0.25,maxSeconds:4};
export function nativeDroppingBallAtGoal(keeper,ball,velocity,attackPolarity=1){
 if(![keeper?.x,keeper?.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite))return null;
 const dir=attackDirection(keeper.team,attackPolarity),D=DROPPING_BALL,towards=-dir*velocity.x;
 if(ball.z<D.reachZ||towards<1)return null;
 const fall=(velocity.z+Math.sqrt(velocity.z*velocity.z+19.62*(ball.z-D.reachZ)))/9.81;
 const line=(52.5+dir*ball.x)/towards,eta=Math.min(fall,line);
 if(eta<D.minSeconds||eta>D.maxSeconds||ball.z+velocity.z*eta-4.905*eta*eta>D.barZ)return null;
 const x=ball.x+velocity.x*eta,y=ball.y+velocity.y*eta;
 if(-dir*x<52.5-D.areaM||Math.abs(y)>D.mouthM)return null;
 return freeze({x:-dir*Math.min(51.9,-dir*x+0.3),y});
}
// In the full match the goalkeeper goes to meet a ball meant for him, or one
// lying loose in his area that he reaches well before anybody else. He comes
// at it from his own goal side, so whatever he does next plays it away.
const KEEPER_FETCH=freeze({paceMps:5,maximumLeadS:1.6,heightM:0.5,passMaximumMps:14,looseMaximumMps:6,
 behindM:0.3,clearM:2,passReachM:26,areaDepthM:16,areaHalfWidthM:19.5,
 goalBoundMps:0.6,mouthM:4.5});
export function nativeKeeperFetchTarget(keeper,players,ball,velocity,delivery=null,attackPolarity=1){
 const dir=attackDirection(keeper.team,attackPolarity),speed=Math.hypot(velocity.x,velocity.y),F=KEEPER_FETCH;
 const meant=delivery?.kind==='pass'&&delivery.team===keeper.team&&delivery.recipientId===keeper.id;
 if(delivery&&!meant||ball.z>F.heightM||speed>(meant?F.passMaximumMps:F.looseMaximumMps))return null;
 // Earliest point of the slowing ball's path that he can reach.
 let point=null;
 for(let t=0;t<=F.maximumLeadS+1e-9;t+=0.1){
  const roll=Math.min(t,speed/2.5),k=speed>1e-6?roll-2.5*roll*roll/(2*speed):0;
  point={x:ball.x+velocity.x*k,y:ball.y+velocity.y*k};
  if(Math.hypot(point.x-keeper.x,point.y-keeper.y)<=F.paceMps*t+0.35)break;
 }
 if(dir*point.x<-52.2)return null;
 const own=Math.hypot(point.x-keeper.x,point.y-keeper.y);
 const nearest=team=>Math.min(Infinity,...players.filter(p=>p.id!==keeper.id&&(p.team===keeper.team)===team).map(p=>Math.hypot(p.x-point.x,p.y-point.y)));
 // Rolling into his goal it is his, whoever else is chasing it.
 const inwards=-dir*velocity.x;
 const goalBound=!meant&&inwards>F.goalBoundMps&&Math.abs(ball.y+velocity.y*(52.5+dir*ball.x)/inwards)<=F.mouthM;
 const clear=goalBound?0:F.clearM;
 if(own>F.passReachM||nearest(false)<own+clear)return null;
 if(!meant&&(dir*point.x>-52.5+F.areaDepthM||Math.abs(point.y)>F.areaHalfWidthM||!goalBound&&nearest(true)<own+clear))return null;
 return freeze({x:bounded(point.x-dir*F.behindM,-51.99,51.99),y:bounded(point.y,-33.49,33.49)});
}

export function resolveNativeCollectiveKeeperIntent(player,{control,players,activeIds,ball,ballPosition,velocity,attackPolarity,baseline,closeDownAllowed=true,fullField=false,mayTouch=true}={}){
 if(typeof closeDownAllowed!=='boolean')throw new TypeError('Boolean native keeper approach permission required');
 const destination=target=>freeze({kind:'destination',target});
 if(player.role==='goalkeeper'){
  if(control?.keeperHold?.keeperId===player.id)return fullField?
   freeze({kind:'destination',target:nativeKeeperCarryTarget(player,players.filter(p=>p.team!==player.team),attackPolarity)}):freeze({kind:'hold-current'});
  const rival=players.filter(q=>activeIds.has(q.id)&&q.team!==player.team).sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y)||a.id.localeCompare(b.id))[0];
  const delivery=control?.delivery;
  const high=delivery?.team!==player.team&&(delivery?.kind==='cross'||delivery?.lofted===true)?planNativeKeeperHighIntercept(player,ballPosition,velocity,attackPolarity,{running:true}):null;
  if(high)return destination(high.target);
  const dropping=fullField&&delivery?.kind!=='shot'?nativeDroppingBallAtGoal(player,ballPosition,velocity,attackPolarity):null;
  if(dropping)return destination(dropping);
  const fetched=fullField&&mayTouch&&velocity?nativeKeeperFetchTarget(player,players.filter(p=>activeIds.has(p.id)),ballPosition,velocity,control?.delivery??null,attackPolarity):null;
  if(fetched)return destination(fetched);
  const close=closeDownAllowed&&delivery?.kind!=='shot'?planNativeKeeperCloseDown(player,rival,ballPosition,velocity,attackPolarity):null;
  return destination(close??baseline(player.team,ball,attackPolarity));
 }
 return null;
}


// Explicit pursuit, shared by bounded and live movement. The previous
// native rebound is a request to pursue, not evidence of possession.
export function planNativeBallPursuit({player,team=player?.team,ball,velocity=null,rebound=false,attackPolarity=1}={}){
 const dir=attackDirection(team,attackPolarity);
 if(typeof rebound!=='boolean'||![player?.x,player?.y,ball?.x,ball?.y].every(Number.isFinite)||
    rebound&&![velocity?.x,velocity?.y].every(Number.isFinite))
  throw new TypeError('Current native ball pursuit geometry required');
 if(!rebound){
  const ballAhead=(ball.x-player.x)*dir;
  return freeze({x:bounded(ball.x+dir*(ballAhead>=-0.10?1.35:-0.32),-51.99,51.99),y:bounded(ball.y,-33.49,33.49)});
 }
 const distance=Math.hypot(ball.x-player.x,ball.y-player.y),horizon=bounded(distance/14,0,0.35);
 const bx=bounded(ball.x+velocity.x*horizon,-51.75,51.75),by=bounded(ball.y+velocity.y*horizon,-33.25,33.25);
 const dx=bx-player.x,dy=by-player.y,gap=Math.hypot(dx,dy);
 const ux=gap>0.05?dx/gap:dir,uy=gap>0.05?dy/gap:0;
 return freeze({x:bounded(bx+0.65*ux,-51.99,51.99),y:bounded(by+0.65*uy,-33.49,33.49)});
}

// Scope explicit exercise duties once from active actors and request
// identities. Numerical movement limits remain the original resolver's.
export function createNativeMovementDutyProvider({activeIds,carryActorId=null,duelActorId=null,interceptorId=null}={}){
 if(!Array.isArray(activeIds)||new Set(activeIds).size!==activeIds.length||
    [carryActorId,duelActorId,interceptorId].some(id=>id!==null&&!activeIds.includes(id)))
  throw new TypeError('Explicit active movement duty participants required');
 const active=new Set(activeIds);
 return (player,{collective,duelActors,ball})=>({
  recoveringDribbleBall:!collective&&(carryActorId!==null||duelActorId!==null)&&
   player.id===(duelActors?duelActors.attacker.id:carryActorId??duelActorId)&&
   Math.hypot(ball.x-player.x,ball.y-player.y)>1.5,
  isolatedCarry:!collective&&carryActorId!==null&&active.has(player.id),
  isolatedDuel:!collective&&duelActorId!==null&&active.has(player.id),
  interceptionChase:interceptorId!==null&&player.id===interceptorId
 });
}
