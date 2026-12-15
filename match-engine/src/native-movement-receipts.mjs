// SE-04B.11: live movement receipt metadata, not an action or authority.
// The caller supplies actual selected target identity and observed plans.
// No scenario identity or fallback classification is accepted here.
export function selectNativeMovementReceiptKind({player,collective,gettingUp,shoulder,slide,delivery,target,openCarry,opposedCarry}={}){
 return (collective&&player.role==='goalkeeper'?'goalkeeping':null)??
  (collective?.[player.id]&&(gettingUp?'getting-up':shoulder?'shoulder-challenge':slide?.phase==='slide'?'press-ball':null)||null)??
  (delivery?.kind==='block'?'block-shot':delivery?.kind==='interception'?'intercept-ball':delivery?.kind==='aerial-approach'?'aerial-approach':
   delivery?.kind==='ground-receive-approach'&&target===delivery.plan.target?'ground-receive-approach':null)??
  (openCarry||opposedCarry?'carry-ball':null)??collective?.[player.id]?.kind??null;
}
export function resolveNativeCarryReceiptPhase({openCarry,opposedCarry}={}){
 if(openCarry)return {carryPhase:openCarry.phase};
 if(opposedCarry)return {carryPhase:opposedCarry.phase};
 return {};
}


// A bounded movement duty can supply its presentation receipt, never
// a contact or ownership witness. Compile the participant scope once.
export function createNativeMovementReceiptProvider({actorId,team,keeperId,blockerId=null,interceptorId=null,carryDuty=false,holdReceivers=false,modern=false}={}){
 return (player,{blockPhase,interceptionPhase,duelActors,gettingUp=false,duelShoulder,duelInterception,duelProfile,duelBallKind,
  carrying=false,receivingApproach=false,defensiveKind=null}={})=>{
  if(blockerId!==null&&player.id===blockerId)return blockPhase==='blocked'||modern&&defensiveKind!=='block'?'press-ball':'block-shot';
  if(interceptorId!==null&&player.id===interceptorId)return interceptionPhase==='flight'?(modern&&defensiveKind!=='interception'?'press-ball':'intercept-ball'):
   ['intercepted','collected'].includes(interceptionPhase)?'carry-ball':'press-ball';
  if(duelActors)return gettingUp?'getting-up':
   duelShoulder?.actorId===player.id&&duelShoulder.sideOn?'shoulder-challenge':
   duelInterception?.actorId===player.id?'intercept-ball':
   (modern||duelProfile==='mixed')&&duelBallKind==='loose'?'press-ball':
   player.id===duelActors.attacker.id?'carry-ball':'press-ball';
  if(player.id===keeperId)return 'goalkeeping';
  if(player.team!==team)return 'press-ball';
  if(player.id===actorId)return carryDuty||carrying?'carry-ball':'approach-ball';
  return receivingApproach?'support-run':holdReceivers?'hold-pass-target':'support-run';
 };
}
export function createNativeCarryPhaseReceiptProvider({solo=false,duel=false,modern=false}={}){
 return ({collective=false,openCarry,opposedCarry,soloPhase,observeDribblePhase}={})=>{
  if(openCarry?.carryIntent)return {carryPhase:openCarry.phase};
  if(modern&&(openCarry||opposedCarry))return resolveNativeCarryReceiptPhase({openCarry,opposedCarry});
  if(!collective&&solo)return {carryPhase:soloPhase};
  if(openCarry||opposedCarry)return resolveNativeCarryReceiptPhase({openCarry,opposedCarry});
  if(!collective&&duel){
   const phase=observeDribblePhase();
   if(phase!==null)return {carryPhase:phase};
  }
  return {};
 };
}
