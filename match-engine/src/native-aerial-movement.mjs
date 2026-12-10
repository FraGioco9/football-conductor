// SE-04B.8: native aerial movement geometry; no fixture identity,
// physical impulse, contact authorization or official result authority.
import {NATIVE_AERIAL_APPROACH_HEIGHTS} from './native-fundamental-mask.mjs';
const freeze=Object.freeze;
const bounded=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export function planNativeAerialContest(players,ball,velocity,height=1.95){
 if(!Array.isArray(players)||![ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z,height].every(Number.isFinite)||
    ball.z<height||ball.z>12||height<0.8||height>2.3)return freeze({});
 const d=velocity.z*velocity.z+19.62*(ball.z-height);
 const eta=(velocity.z+Math.sqrt(d))/9.81;
 if(!(eta>0&&eta<=3))return freeze({});
 const target=freeze({x:bounded(ball.x+velocity.x*eta,-51.99,51.99),y:bounded(ball.y+velocity.y*eta,-33.49,33.49)});
 const result={};
 for(const team of ['home','away']){
  const candidates=players.filter(p=>p.team===team&&p.role!=='goalkeeper'&&[p.x,p.y,p.vx,p.vy].every(Number.isFinite))
   .map(p=>({p,gap:Math.hypot(p.x-target.x,p.y-target.y)}))
   .filter(c=>c.gap<=0.35+Math.min(7*eta,Math.hypot(c.p.vx,c.p.vy)*eta+4.5*eta*eta))
   .sort((a,b)=>a.gap-b.gap||a.p.id.localeCompare(b.p.id));
  if(candidates.length){const {p}=candidates[0];result[p.id]=freeze({kind:'aerial-approach',target,etaS:eta,decisionOnly:true,officialPossession:false});}
 }
 return freeze(result);
}

export function planNativePermittedAerialContest(players,ball,velocity,surfaces){
 const result={},teams=new Set();
 for(const surface of surfaces){
  const height=NATIVE_AERIAL_APPROACH_HEIGHTS[surface];
  if(!height)throw new TypeError('Known aerial approach surface required');
  const plans=planNativeAerialContest(players,ball,velocity,height);
  for(const [id,plan] of Object.entries(plans)){
   const team=players.find(p=>p.id===id)?.team;
   if(teams.has(team))continue;
   teams.add(team);result[id]=freeze({...plan,surface,height});
  }
 }
 return freeze(result);
}

export function planNativeDescendingDeliveryTarget(ball,ballPosition,velocity,height){
 if(![ball?.x,ball?.y,ballPosition?.z,velocity?.x,velocity?.y,velocity?.z,height].every(Number.isFinite))return null;
 const discriminant=velocity.z*velocity.z+19.62*(ballPosition.z-height);
 if(discriminant<0)return null;
 const t=(velocity.z+Math.sqrt(discriminant))/9.81;
 if(!(t>0&&t<=3))return null;
 const px=ball.x+velocity.x*t,py=ball.y+velocity.y*t;
 const speed=Math.hypot(velocity.x,velocity.y);
 const offset=height===0.85&&speed>0.15?0.42/speed:0;
 return freeze({x:bounded(px+velocity.x*offset,-51.99,51.99),
  y:bounded(py+velocity.y*offset,-33.49,33.49)});
}
