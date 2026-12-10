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
