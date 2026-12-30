// ME02-A3-P2: pure, opt-in integer 60 Hz reference clock. No native or official authority.
// Each call consumes one original interval (previous tick, tick]; source authentication is P3.
// Policy values must be supplied explicitly; this module has no production allowances.
const VERSION="me02-a3-period-clock-v1";
const KINDS=Object.freeze(["throw-in","corner","goal-kick","kickoff","free-kick","indirect-free-kick","penalty"]);
const F=Object.freeze;
function requireClock(ok,message){if(!ok)throw new TypeError(message);}

function nonnegative(n){return Number.isSafeInteger(n)&&n>=0;}

function plus(a,b){const n=a+b;requireClock(nonnegative(n),'Clock counter overflow');return n;}

function sourceId(x){return typeof x==='string'&&x.trim().length>0;}

// A frozen shape alone is not an authenticated reducer checkpoint.
const checkpoints=new WeakSet(),terminalDecisions=new WeakMap(),endReceipts=new WeakMap();
function checkpoint(value){const s=F(value);checkpoints.add(s);return s;}
function isCheckpoint(s){return checkpoints.has(s);}
function dense(a,predicate){return Array.isArray(a)&&Array.from({length:a.length},(_,i)=>i).every(i=>Object.hasOwn(a,i)&&predicate(a[i]));}
function dataRecord(value){return value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value))&&Reflect.ownKeys(value).every(k=>typeof k==='string'&&Object.hasOwn(Object.getOwnPropertyDescriptor(value,k),'value'));}

export function createClockState({policyVersion,nominalPeriodTicks,ordinaryAllowanceTicks}={}){
 requireClock(sourceId(policyVersion),'Explicit immutable policy version required');
 requireClock(Array.isArray(nominalPeriodTicks)&&nominalPeriodTicks.length>=1&&nominalPeriodTicks.length<=4&&dense(nominalPeriodTicks,n=>nonnegative(n)&&n>0),'Explicit positive nominal period ticks required');
 requireClock(dataRecord(ordinaryAllowanceTicks)&&Object.keys(ordinaryAllowanceTicks).every(k=>KINDS.includes(k)&&nonnegative(ordinaryAllowanceTicks[k])),'Explicit known per-kind allowances required');
 const policy=F({version:policyVersion,nominalPeriodTicks:F([...nominalPeriodTicks]),ordinaryAllowanceTicks:F({...ordinaryAllowanceTicks})});
 policy.nominalPeriodTicks.reduce(plus,0);
 return checkpoint({version:VERSION,policy,phase:'awaiting-period',physicalTick:0,periodIndex:-1,
  periodStartTick:null,periodStartSource:null,nominalTicks:null,periodSportingTicks:0,periodLiveTicks:0,
  totalSportingTicks:0,totalLiveTicks:0,qualifyingLossTicks:0,extraordinaryLossTicks:0,ordinaryExcessTicks:0,
  initialAnnouncedMinutes:null,initialRecoveryTicks:null,additionalRecoveryLossTicks:0,minimumTargetTicks:null,
  episode:null,lastClosedEpisode:null,lastInterval:null,periodEnd:null,periodReceipts:F([]),
  officialMatchAuthority:false});
}

export function roundedRecoveryMinutes(ticks){
 requireClock(nonnegative(ticks),'Nonnegative integer qualifying loss required');
 return Math.floor(ticks/3600)+(ticks%3600>=1800?1:0);
}

export function advanceClock(state,observation={}){
 const {tick,kind,boundaryKind=null,episodeTick=null,take=false,extraordinarySources=[],startSource=null}=observation;
 requireClock(isCheckpoint(state)&&state.phase!=='complete','Active diagnostic clock state required');
 requireClock(dataRecord(observation)&&Object.keys(observation).every(k=>['tick','kind','boundaryKind','episodeTick','take','extraordinarySources','startSource'].includes(k)),'Explicit interval fields required');
 requireClock(nonnegative(tick)&&tick===plus(state.physicalTick,1),'Consecutive original physical ticks required');
 requireClock(['outside','period-start','live','dead-ball'].includes(kind)&&typeof take==='boolean','Known interval classification required');
 requireClock(dense(extraordinarySources,sourceId)&&new Set(extraordinarySources).size===extraordinarySources.length,'Distinct extraordinary source identities required');
 const reasons=F([...extraordinarySources].sort());
 const interval=F({tick,kind,boundaryKind,episodeTick,take,extraordinarySources:reasons,startSource});
 if(kind==='outside'||kind==='period-start'){
  requireClock(state.phase==='awaiting-period'&&boundaryKind===null&&episodeTick===null&&!take&&!reasons.length,'Only authenticated non-sporting interval before period start');
  if(kind==='outside'){
   requireClock(startSource===null,'Outside interval cannot start period');
   return checkpoint({...state,physicalTick:tick,lastInterval:interval});
  }
  const i=state.periodIndex+1;
  requireClock(sourceId(startSource)&&i<state.policy.nominalPeriodTicks.length&&!state.periodReceipts.some(r=>r.startSource===startSource),'Unique authenticated period start required');
  return checkpoint({...state,phase:'period-active',physicalTick:tick,periodIndex:i,periodStartTick:tick,periodStartSource:startSource,nominalTicks:state.policy.nominalPeriodTicks[i],
   periodSportingTicks:0,periodLiveTicks:0,qualifyingLossTicks:0,extraordinaryLossTicks:0,ordinaryExcessTicks:0,
   initialAnnouncedMinutes:null,initialRecoveryTicks:null,additionalRecoveryLossTicks:0,minimumTargetTicks:null,
   episode:null,lastClosedEpisode:null,periodEnd:null,lastInterval:interval});
 }
 requireClock(state.phase==='period-active'&&startSource===null,'Authenticated period must be active');
 let episode=state.episode,lastClosedEpisode=state.lastClosedEpisode,ordinary=0,extraordinary=0;
 if(kind==='live'){
  requireClock(!episode&&episodeTick===null&&!take&&!reasons.length,'Live interval cannot bypass pending restart or claim dead-ball loss');
  if(boundaryKind!==null){
   requireClock(KINDS.includes(boundaryKind)&&Object.hasOwn(state.policy.ordinaryAllowanceTicks,boundaryKind),'Missing explicit restart allowance');
   episode=F({eventTick:tick,kind:boundaryKind,allowanceTicks:state.policy.ordinaryAllowanceTicks[boundaryKind],ordinaryTicks:0,extraordinaryTicks:0,excessTicks:0});
  }
 }else{
  requireClock(boundaryKind===null,'Dead-ball interval cannot create new ordinary boundary');
  requireClock(episode?episodeTick===episode.eventTick:episodeTick===null&&!take&&reasons.length>0,'Dead-ball interval must reference current episode or verified extraordinary loss');
  if(reasons.length){
   extraordinary=1;
   if(episode)episode=F({...episode,extraordinaryTicks:plus(episode.extraordinaryTicks,1)});
  }else{
   const ordinaryTicks=plus(episode.ordinaryTicks,1);
   ordinary=ordinaryTicks>episode.allowanceTicks?1:0;
   episode=F({...episode,ordinaryTicks,excessTicks:plus(episode.excessTicks,ordinary)});
  }
  if(take){
   lastClosedEpisode=F({...episode,closeTick:tick,closure:'authenticated-take'});
   episode=null;
  }
 }
 const elapsed=plus(state.periodSportingTicks,1),lost=ordinary+extraordinary;
 const totalLoss=plus(state.qualifyingLossTicks,lost);
 let announced=state.initialAnnouncedMinutes,initial=state.initialRecoveryTicks,additional=state.additionalRecoveryLossTicks,target=state.minimumTargetTicks;
 if(elapsed===state.nominalTicks){
  announced=roundedRecoveryMinutes(totalLoss);
  initial=announced*3600;
  requireClock(nonnegative(initial),'Initial recovery overflow');
  target=plus(state.nominalTicks,initial);
 }else if(elapsed>state.nominalTicks){
  requireClock(target!==null,'Missing nominal recovery checkpoint');
  additional=plus(additional,lost);
  target=plus(plus(state.nominalTicks,initial),additional);
 }
 const live=kind==='live'?1:0;
 return checkpoint({...state,physicalTick:tick,periodSportingTicks:elapsed,periodLiveTicks:plus(state.periodLiveTicks,live),
  totalSportingTicks:plus(state.totalSportingTicks,1),totalLiveTicks:plus(state.totalLiveTicks,live),
  qualifyingLossTicks:totalLoss,extraordinaryLossTicks:plus(state.extraordinaryLossTicks,extraordinary),ordinaryExcessTicks:plus(state.ordinaryExcessTicks,ordinary),
  initialAnnouncedMinutes:announced,initialRecoveryTicks:initial,additionalRecoveryLossTicks:additional,minimumTargetTicks:target,
  episode,lastClosedEpisode,lastInterval:interval});
}

export function recordPeriodEnd(state,{tick,decisionSource}={}){
 // This records an externally adjudicated diagnostic end; it is not a whistle,
 // threat, penalty-completion or physical-provenance decision. P3 owns that gate.
 requireClock(isCheckpoint(state)&&state.phase==='period-active'&&tick===state.physicalTick&&sourceId(decisionSource),'Current diagnostic period end decision required');
 requireClock(state.minimumTargetTicks!==null&&state.periodSportingTicks>=state.minimumTargetTicks,'Minimum sporting target not reached');
 requireClock(!state.periodReceipts.some(r=>r.decisionSource===decisionSource),'Duplicate period end identity');
 requireClock(state.episode?.kind!=='penalty','Pending penalty requires separate completion authority');
 const closed=state.episode?F({...state.episode,closeTick:tick,closure:'period-ended-without-take'}):state.lastClosedEpisode;
 const receipt=F({periodIndex:state.periodIndex,startSource:state.periodStartSource,decisionSource,startTick:state.periodStartTick,endTick:tick,
  nominalTicks:state.nominalTicks,sportingTicks:state.periodSportingTicks,liveTicks:state.periodLiveTicks,qualifyingLossTicks:state.qualifyingLossTicks,
  extraordinaryLossTicks:state.extraordinaryLossTicks,ordinaryExcessTicks:state.ordinaryExcessTicks,initialAnnouncedMinutes:state.initialAnnouncedMinutes,
  initialRecoveryTicks:state.initialRecoveryTicks,additionalRecoveryLossTicks:state.additionalRecoveryLossTicks,minimumTargetTicks:state.minimumTargetTicks,
  cancelledEpisode:state.episode?closed:null,officialMatchAuthority:false});
 return checkpoint({...state,phase:state.periodIndex+1===state.policy.nominalPeriodTicks.length?'complete':'awaiting-period',
  episode:null,lastClosedEpisode:closed,periodEnd:receipt,periodReceipts:F([...state.periodReceipts,receipt])});
}

// A3-P3b reference terminal ordering. Classification inputs are diagnostic
// fixtures or authenticated adapter observations, never a production law.
export function evaluateDiagnosticTerminal(state,{classification='unknown',threat=null,continuation=null,
 maxContinuationTicks,pendingPenalty=false}={}){
 requireClock(isCheckpoint(state)&&state.phase==='period-active'&&
  nonnegative(maxContinuationTicks)&&typeof pendingPenalty==='boolean','Explicit diagnostic terminal policy required');
 requireClock(['boundary','dead-ball','neutral','threat','unknown'].includes(classification),'Unknown terminal classification');
 const result=(decision,reason,nextContinuation=null)=>{const d=F({decision,reason,continuation:nextContinuation});terminalDecisions.set(d,state);return d;};
 if(state.minimumTargetTicks===null||state.periodSportingTicks<state.minimumTargetTicks)
  return result('continue','below-minimum');
 if(pendingPenalty||state.episode?.kind==='penalty')return result('blocked','mandatory-penalty-authority-missing');
 if(classification==='boundary'||classification==='dead-ball'||classification==='neutral')
  return result('end','diagnostic-'+classification);
 if(classification!=='threat')return result('blocked','terminal-classification-missing');
 if(!threat||!sourceId(threat.id)||!nonnegative(threat.startedAtTick)||threat.startedAtTick>state.physicalTick)
  return result('blocked','threat-source-missing');
 const first=continuation??F({id:threat.id,targetTick:state.physicalTick});
 if(!sourceId(first.id)||!nonnegative(first.targetTick)||first.targetTick>state.physicalTick)
  return result('blocked','invalid-continuation');
 if(threat.id!==first.id||threat.startedAtTick>=first.targetTick)
  return result('end','diagnostic-new-threat-not-entitled');
 if(state.physicalTick-first.targetTick>=maxContinuationTicks)
  return result('end','diagnostic-continuation-bound');
 return result('continue','diagnostic-existing-threat',first);
}
export function createDiagnosticEndReceipt(clock,decision,boundaryEvent=null){
 requireClock(isCheckpoint(clock)&&terminalDecisions.get(decision)===clock&&decision?.decision==='end'&&sourceId(decision.reason),'Diagnostic terminal decision required');
 const ended=recordPeriodEnd(clock,{tick:clock.physicalTick,decisionSource:decision.reason+':'+clock.physicalTick});
 const receipt=ended.periodEnd,cancel=receipt.cancelledEpisode;
 requireClock(cancel?boundaryEvent?.tick===cancel.eventTick&&boundaryEvent.restart?.type===cancel.kind&&Object.isFrozen(boundaryEvent)&&Object.isFrozen(boundaryEvent.restart):
  boundaryEvent===null,'End receipt must preserve exact cancelled boundary identity');
 const endReceipt=F({version:'a3-diagnostic-end-v1',clockReceipt:receipt,tick:receipt.endTick,
  periodIndex:receipt.periodIndex,playedTicks:ended.totalLiveTicks,reason:decision.reason,
  boundaryEvent,diagnosticOnly:true,officialMatchAuthority:false});
 endReceipts.set(endReceipt,ended);
 return F({state:ended,endReceipt});
}
// Consumers authenticate against the private read-only session view and
// their own current physics/event references; no independent whistle logic.
export function requireDiagnosticEndReceipt(read,receipt,tick,playedTicks,periodIndex,event){
 const view=typeof read==='function'?read():null;
 requireClock(!view?.blocked&&view?.endReceipt===receipt&&endReceipts.get(receipt)===view.state&&receipt?.version==='a3-diagnostic-end-v1'&&
  receipt.diagnosticOnly===true&&receipt.officialMatchAuthority===false&&
  receipt.tick===tick&&receipt.playedTicks===playedTicks&&receipt.periodIndex===periodIndex&&
  view.state?.physicalTick===tick&&view.state.totalLiveTicks===playedTicks&&
  view.state.periodEnd===receipt.clockReceipt&&
  view.state.phase===(periodIndex+1===view.state.policy.nominalPeriodTicks.length?'complete':'awaiting-period')&&
  (!receipt.boundaryEvent||receipt.boundaryEvent===event),'A3 requires exact shared current diagnostic period end receipt');
 return receipt;
}

// Internal exact-tick projection, not a public clock or official result.
// Nominal offsets deliberately exclude recovery in preceding periods.
export function projectDiagnosticSportingClock(state){
 requireClock(isCheckpoint(state),'Authentic clock checkpoint required for projection');
 const i=state.periodIndex,active=i>=0;
 const offset=active?state.policy.nominalPeriodTicks.slice(0,i).reduce(plus,0):0;
 const local=state.periodSportingTicks,nominal=state.nominalTicks;
 const base=plus(offset,active?Math.min(local,nominal):0);
 const added=active?Math.max(0,local-nominal):0;
 const label=ticks=>{const seconds=Math.floor(ticks/60);return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');};
 return F({version:'a3-sporting-projection-v1',policyVersion:state.policy.version,phase:state.phase,
  periodIndex:i,periodId:active?['regulation-1','regulation-2','extra-time-1','extra-time-2'][i]:null,
  physicalTick:state.physicalTick,periodStartTick:state.periodStartTick,nominalPeriodTicks:nominal,
  nominalOffsetTicks:offset,periodSportingTicks:local,periodLiveTicks:state.periodLiveTicks,
  nominalDisplayTicks:base,addedDisplayTicks:added,display:label(base)+(added>0?' + '+label(added):''),
  qualifyingLossTicks:state.qualifyingLossTicks,initialAnnouncedMinutes:state.initialAnnouncedMinutes,
  initialRecoveryTicks:state.initialRecoveryTicks,additionalRecoveryLossTicks:state.additionalRecoveryLossTicks,
  minimumTargetTicks:state.minimumTargetTicks,totalSportingTicks:state.totalSportingTicks,totalLiveTicks:state.totalLiveTicks,
  diagnosticOnly:true,officialMatchAuthority:false});
}
