/** #776: pure, inert Rewards planner. The caller MUST independently verify sporting
 * authority, pin season policy, and authorize funds and writes. No DB, clock, HTTP,
 * funding, or ledger posting here. A valid projection is not certification. */
import clubs from '../../data/clubs.json' with {type:'json'};
import {REWARDS_VERSION,REWARD_IDS,competitionRewards,pointsReference,placementReference,participationInstallments,plannedRewardInstallments,rewardTotals} from '../../assets/competition-rewards.mjs';

import {ECONOMY_V2_REWARDS,economyV2RewardRule} from './economy-v2-rewards.mjs';

const clubKeys=new Set(clubs.map(c=>c.countryId+'-'+c.clubId));
const textOrder=(a,b)=>a<b?-1:a>b?1:0;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const fail=code=>{throw Error('reward_'+code)};
const boundedText=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\u0000-\u001f]/.test(x);
const total=rows=>rows.reduce((s,r)=>s+r.amountBaseCc,0);

export function supportsRewardVersion(version){
 return version===REWARDS_VERSION||version===ECONOMY_V2_REWARDS;
}

export function rewardParticipationAtPayday(id,day,version){
 if(!supportsRewardVersion(version))fail('invalid_scope');
 if(version===ECONOMY_V2_REWARDS){
  const rule=economyV2RewardRule(id);
  if(!rule)fail('invalid_membership');
  return !rule.international&&day===28?rule.guarantee:0;
 }
 const rule=competitionRewards(id);
 if(!rule)fail('invalid_membership');
 return participationInstallments(rule)[day===28?0:1];
}

export function planRewardSettlement(input){
 if(!input||!uuid(input.generation)||!integer(input.season)||input.season===0||
    ![28,56].includes(input.day)||!supportsRewardVersion(input.rewardVersion)||!hash(input.evidenceHash))fail('invalid_scope');
 const {generation,season,day,rewardVersion,evidenceHash}=input;
 if(!Array.isArray(input.competitions)||input.competitions.length!==REWARD_IDS.length)fail('incomplete_world');
 const byId=new Map(input.competitions.map(c=>[c?.competitionId,c]));
 if(byId.size!==REWARD_IDS.length||REWARD_IDS.some(id=>!byId.has(id)))fail('incomplete_world');
 const economyV2=rewardVersion===ECONOMY_V2_REWARDS;
 const domestic=new Set(),international=new Set(),rows=[];
 let expected=0,annualBudgetBaseCc=0,startingHoldBaseCc=0;
 for(const competitionId of REWARD_IDS){
  const rule=economyV2?economyV2RewardRule(competitionId):competitionRewards(competitionId),c=byId.get(competitionId);
  const entrants=c.entrants;
  if(!Array.isArray(entrants)||entrants.length!==rule.capacity||new Set(entrants).size!==rule.capacity||
     entrants.some(k=>!clubKeys.has(k)))fail('invalid_entrants');
  const membership=new Set(entrants),global=rule.international?international:domestic;
  for(const k of entrants){
   if(global.has(k)||(!rule.international&&k.split('-')[0]!==competitionId.split('-')[0]))fail('invalid_membership');
   global.add(k);
  }
  const amounts=[];
  const add=(clubKey,component,amountBaseCc)=>{
   if(!integer(amountBaseCc)||!membership.has(clubKey))fail('invalid_amount');
   const businessKey=['reward',generation,season,competitionId,component,clubKey,day].join(':');
   amounts.push(Object.freeze({businessKey,competitionId,clubKey,component,amountBaseCc}));
  };
  const schedule=economyV2?null:plannedRewardInstallments(rule);
  const firstDay=schedule?schedule[0].total:rule.day28;
  const due=day===28?firstDay:rule.pool-firstDay;
  const participation=rewardParticipationAtPayday(competitionId,day,rewardVersion);
  if(participation>0||!economyV2)for(const k of entrants)add(k,'participation',participation);
  if(day===56){
   const table=c.table;
   if(!Array.isArray(table)||table.length!==rule.capacity||new Set(table.map(t=>t?.clubId)).size!==rule.capacity||
      new Set(table.map(t=>t?.rank)).size!==rule.capacity||table.some(t=>!membership.has(t.clubId)||
      !Number.isInteger(t.rank)||t.rank<1||t.rank>rule.capacity||
      t.played!==(rule.international?6:30)||!integer(t.points)||t.points>3*t.played))fail('incomplete_table');
   const ranked=[...table].sort((a,b)=>a.rank-b.rank||textOrder(a.clubId,b.clubId));
   if(ranked.some((t,i)=>i>0&&t.points>ranked[i-1].points))fail('invalid_rank');
   if(!economyV2){
    const allocation=pointsReference(rule,ranked.map(t=>({id:t.clubId,weight:t.points})),ranked.map(t=>t.clubId));
    if(allocation.status!=='calculated-reference')fail(allocation.status);
    for(const a of allocation.allocations)add(a.id,'points',a.amount);
   }
   if(!rule.international){
    for(const t of ranked){
     const amount=economyV2?rule.ranks[t.rank-1]-rule.guarantee:rule.awards[t.rank-1];
     add(t.clubId,'placement',amount);
    }
   }else{
    const placement=economyV2?rule.awards:placementReference(rule);
    if(economyV2){
     const rounds=6;
     if(ranked.some(t=>!integer(t.won)||!integer(t.drawn)||t.won+t.drawn>rounds||
      t.points!==3*t.won+t.drawn)||ranked.reduce((sum,t)=>sum+2*t.won+t.drawn,0)!==rule.capacity*rounds)
      fail('invalid_cup_league_results');
     for(const t of ranked)add(t.clubId,'points',t.won*rule.match+t.drawn*(rule.match/2));
    }
    const outcomes=c.outcomes,awards=new Map(placement.map(p=>[p.id,p]));
    if(!Array.isArray(outcomes)||outcomes.length!==rule.capacity||new Set(outcomes.map(o=>o?.clubId)).size!==rule.capacity||
       outcomes.some(o=>!membership.has(o.clubId)||!awards.has(o.outcome)))fail('incomplete_outcomes');
    const qualified=new Set(ranked.slice(0,12).map(t=>t.clubId));
    for(const p of placement)if(outcomes.filter(o=>o.outcome===p.id).length!==p.count)fail('invalid_outcome_count');
    for(const o of outcomes){
     if(qualified.has(o.clubId)===(o.outcome==='leagueEliminated'))fail('invalid_outcome_membership');
     add(o.clubId,'placement',awards.get(o.outcome).amount);
    }
   }
  }
  if(schedule)for(const component of ['participation','points','placement']){
   if(total(amounts.filter(a=>a.component===component))!==schedule[day===28?0:1][component])fail('component_mismatch');
  }
  if(total(amounts)!==due)fail('competition_mismatch');
  rows.push(...amounts);expected+=due;annualBudgetBaseCc+=rule.pool;
  startingHoldBaseCc+=day===28?rule.pool:due;
 }
 if([...international].some(k=>!domestic.has(k)))fail('invalid_cup_membership');
 if(annualBudgetBaseCc!==rewardCalendarBudget(rewardVersion).annual||total(rows)!==expected||
    new Set(rows.map(r=>r.businessKey)).size!==rows.length)fail('world_mismatch');
 rows.sort((a,b)=>textOrder(a.businessKey,b.businessKey));
 return Object.freeze({generation,season,day,rewardVersion,evidenceHash,annualBudgetBaseCc,startingHoldBaseCc,
  totalBaseCc:expected,endingHoldBaseCc:startingHoldBaseCc-expected,rows:Object.freeze(rows)});
}

// Deterministic projection into the existing ledger contract. No authority or write.
export function rewardPostingIntents(plan,binding){
 if(!plan||!binding||!hash(binding.manifestHash)||!boundedText(binding.configVersion,100)||
    !boundedText(binding.actorId,160)||!boundedText(binding.holdId,240))fail('invalid_binding');
 if(!Array.isArray(plan.rows)||plan.rows.some(r=>!r||Object.hasOwn(r,'amountArc')||!integer(r.amountBaseCc)))fail('invalid_amount');
 const sourceId='reward-manifest:'+binding.manifestHash;
 return plan.rows.filter(r=>r.amountBaseCc>0).map(r=>({
  businessKey:r.businessKey,requestKey:r.businessKey,purpose:'REWARD',actorKind:'system',
  actorId:binding.actorId,configVersion:binding.configVersion,sourceId,
  generation:plan.generation,season:plan.season,day:plan.day,holdId:binding.holdId,
  lines:[{accountId:'club:'+r.clubKey,amountCc:r.amountBaseCc},{accountId:'reserve',amountCc:-r.amountBaseCc}]
 }));
}

// Caller supplies complete scope receipts and reversal references from the ledger,
// and a guarded hold/global reconciliation read. Unknown reads MUST NOT be passed as clean.
export function reconcileRewardPlan(plan,binding,{receipts,reversedIds,holdRemainingBaseCc,ledgerOk}={}){
 const intents=rewardPostingIntents(plan,binding),expected=new Map(intents.map(i=>[i.businessKey,i]));
 if(!Array.isArray(receipts)||!Array.isArray(reversedIds)||!integer(holdRemainingBaseCc)||typeof ledgerOk!=='boolean')
  return {status:'unknown',missingKeys:[],paidBaseCc:null};
 const mismatch=()=>({status:'mismatch',missingKeys:[],paidBaseCc:null});
 if(!ledgerOk)return mismatch();
 const seen=new Set(),ids=new Set(),reversed=new Set(reversedIds);
 let paidBaseCc=0;
 for(const r of receipts){
  const i=expected.get(r?.business_key);
  if(!i||seen.has(i.businessKey)||!boundedText(r.id,240)||ids.has(r.id)||reversed.has(r.id)||r.reversal_of!==null||
     r.request_key!==i.requestKey||r.purpose!==i.purpose||r.actor_kind!==i.actorKind||r.actor_id!==i.actorId||
     r.config_version!==i.configVersion||r.source_id!==i.sourceId||r.generation!==i.generation||
     r.season!==i.season||r.day!==i.day||r.hold_id!==i.holdId)return mismatch();
  let lines;try{lines=JSON.parse(r.lines_json)}catch{return mismatch()}
  if(!Array.isArray(lines)||lines.length!==i.lines.length||
     i.lines.some(l=>!lines.some(x=>x?.accountId===l.accountId&&x.amountCc===l.amountCc)))return mismatch();
  seen.add(i.businessKey);ids.add(r.id);
  paidBaseCc+=i.lines.find(l=>l.amountCc>0).amountCc;
 }
 if(holdRemainingBaseCc!==plan.startingHoldBaseCc-paidBaseCc)return mismatch();
 const missingKeys=intents.filter(i=>!seen.has(i.businessKey)).map(i=>i.businessKey);
 return {status:missingKeys.length?'pending':'complete',missingKeys,paidBaseCc};
}

/** One canonical monetary schedule for calendar and posting consumers. */
export function rewardCalendarBudget(version=REWARDS_VERSION){
 if(!supportsRewardVersion(version))fail('invalid_scope');
 if(version===ECONOMY_V2_REWARDS){
  const rules=REWARD_IDS.map(economyV2RewardRule);
  const annual=rules.reduce((sum,rule)=>sum+rule.pool,0);
  const day28=rules.reduce((sum,rule)=>sum+rule.day28,0);
  return Object.freeze({version,annual,day28,day56:annual-day28});
 }
 const annual=rewardTotals().pool;
 const day28=REWARD_IDS.reduce((sum,id)=>sum+plannedRewardInstallments(competitionRewards(id))[0].total,0);
 return Object.freeze({version,annual,day28,day56:annual-day28});
}

export {ECONOMY_V2_REWARDS};
