// Validated lookup and read-only evidence projection for the playable LABs.
import {SMALL_SIDED_LAB_SCENARIOS,AERIAL_LAB_SCENARIOS} from './small-sided-lab-scenarios.mjs';
export function getActionLabScenario(id){
 const value=SMALL_SIDED_LAB_SCENARIOS.find(x=>x.id===id)??AERIAL_LAB_SCENARIOS.find(x=>x.id===id);
 if(!value)throw new RangeError('Unknown controlled Match Engine action LAB');
 return value;
}
// This projection never makes a football outcome claim. A visible positive
// event must be derived from the actual private Rapier engine/session.
// A read-only projection. The caller cannot authenticate Rapier events;
// ONLY the closed createEngine-produced shoe timeline/action does so.
export function classifyActionLabEvidence(spec,{
 tick,action=null,starts=[],priorPass=null,opponentEarlier=false,
 challengeSide='away'
}={}){
 if(!spec||!(SMALL_SIDED_LAB_SCENARIOS.includes(spec)||AERIAL_LAB_SCENARIOS.includes(spec))||
    !Number.isSafeInteger(tick)||tick<0||
    !Array.isArray(starts)||new Set(starts).size!==starts.length||
    starts.some(id=>typeof id!=='string'||
      !/^(home|away)-(?:[1-9]|10|11)$/.test(id)))
  throw new TypeError('Invalid measured Action LAB frame');
 if(action!==null&&(
    action.tick!==tick||action.appliedByRapier!==true||
    action.actualPhysicsImpulseApplied!==true||
    action.officialMatchAction!==false||
    starts.length!==1||starts[0]!==action.playerId||
    !['pass','shot','cross','save','tackle','interception','carry','clearance'].includes(action.action)))
  throw new TypeError('Never award an action without a single same-tick real shoe START');
 if(typeof opponentEarlier!=='boolean')throw new TypeError('Boolean contact history required');
 if(!['home','away'].includes(challengeSide))
  throw new TypeError('Known controlled contact side required');
 if(priorPass!==null&&(
    !Number.isSafeInteger(priorPass.tick)||priorPass.tick>=tick||
    typeof priorPass.playerId!=='string'||
    typeof priorPass.recipientId!=='string'||
    priorPass.recipientId===priorPass.playerId||
    !priorPass.recipientId.startsWith(priorPass.team+'-')||
    !['home','away'].includes(priorPass.team)))
  throw new TypeError('Invalid prior genuine physical pass');
 const pass=spec.goal==='pass'&&action?.action==='pass';
 const shot=spec.goal==='shot'&&action?.action==='shot';
 const cross=spec.goal==='cross'&&action?.action==='cross';
 const save=spec.goal==='save'&&action?.action==='save';
 const tackle=spec.goal==='tackle'&&action?.action==='tackle';
 const interception=spec.goal==='interception'&&
  action?.action==='interception';
 const carry=spec.goal==='carry'&&action?.action==='carry';
 const receiver=spec.goal==='control'&&priorPass!==null&&
  !opponentEarlier&&starts.length===1&&
  starts[0]===priorPass.recipientId;
 const opposition=spec.goal==='opponent-contact'&&
  starts.length===1&&starts[0].startsWith(challengeSide+'-');
 const situation=spec.mode==='situation'&&action!==null;
 const witness=Boolean(pass||shot||cross||save||tackle||interception||carry||receiver||opposition||situation);
 return Object.freeze({
  tick,witnessed:witness,kind:spec.goal,
  verifiedShoeImpulse:Boolean(pass||shot||cross||save||tackle||interception||carry||situation),
  realContactObserved:starts.length>0,
  verifiedReceivingShoeContact:Boolean(receiver),
  observedOpponentShoeContact:Boolean(opposition),
  officialPossession:false,officialGoal:false,officialMatchAction:false,
  tackleConfirmed:null,dribbleConfirmed:null,passCompleted:null
 });
}
