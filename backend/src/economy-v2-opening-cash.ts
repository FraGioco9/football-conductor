import manifest from '../../tools/economy-v2-standalone/manifest.json' with {type:'json'};
import {ECONOMY_V2_REWARDS,rewardParticipationAtPayday} from './reward-settlement-plan.mjs';
import type {ApprovedSnapshot} from './catalogue-snapshot.ts';

const countryOrder=['IT','ENG','ES','DE','FR','PT','NL','BR'];
const {activeStatusCounts,freeBudgetByStatus}=manifest.economy;
const statusCeilings=activeStatusCounts.map((_,i)=>activeStatusCounts.slice(0,i+1).reduce((a,b)=>a+b,0));

export function economyV2OpeningCapital(clubKeys:readonly string[],snapshot:ApprovedSnapshot,wages:ReadonlyMap<string,number>){
 const leagues=new Map(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-'))
  .flatMap(b=>b.clubIds.map(id=>[id,b.competitionId] as const)));
 if(leagues.size!==256||wages.size!==leagues.size)throw Error('opening league wage coverage mismatch');
 return clubKeys.map(clubKey=>{
  const league=leagues.get(clubKey);
  if(!league)return {clubKey,amountBaseCc:0};
  const [country,number]=clubKey.split('-');
  const rank=(Number(number)-1)*countryOrder.length+countryOrder.indexOf(country)+1;
  const status=statusCeilings.findIndex(limit=>rank<=limit),wage=wages.get(clubKey);
  if(wage===undefined||!Number.isSafeInteger(wage)||wage<=0||!Number.isInteger(rank)||rank<1||
   !countryOrder.includes(country)||status<0)throw Error('invalid opening wage or club tier');
  const guarantee=rewardParticipationAtPayday(league,28,ECONOMY_V2_REWARDS);
  const amountBaseCc=wage-guarantee+freeBudgetByStatus[status];
  if(!Number.isSafeInteger(amountBaseCc)||amountBaseCc<1)throw Error('invalid opening capital');
  return {clubKey,amountBaseCc};
 });
}
