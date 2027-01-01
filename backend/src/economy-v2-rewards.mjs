// The approved standalone manifest supplies the values for this policy version.
import manifest from '../../tools/economy-v2-standalone/manifest.json' with {type:'json'};
import {competitionRewards, INTERNATIONAL_OUTCOMES, REWARD_IDS} from '../../assets/competition-rewards.mjs';

export const ECONOMY_V2_REWARDS = 'economy-v2-v1';

function buildRule(id) {
 const competition = competitionRewards(id);
 const {domestic, cups} = manifest.economy;
 if (!competition.international) {
  const ranks = Object.freeze([...domestic[competition.id.at(-1)]]);
  const guarantee = Math.min(...ranks);
  const pool = ranks.reduce((total, award) => total + award, 0);
  return {capacity:ranks.length, international:false, ranks, guarantee, pool,
   day28:guarantee * ranks.length};
 }
 const cup = cups[competition.id === 'int-1' ? 'sovereign' : 'federation'];
 const awards = Object.freeze(INTERNATIONAL_OUTCOMES.map((outcome, index) => Object.freeze({...outcome, amount:cup.bands[index]})));
 return {capacity:competition.capacity, international:true, awards, match:cup.match, pool:cup.pool, day28:0};
}

const rules = new Map(REWARD_IDS.map(id => [id, Object.freeze(buildRule(id))]));
const annual = [...rules.values()].reduce((total, rule) => total + rule.pool, 0);
if (manifest.version !== 'ECOV2-CC-SYN-v3' || annual !== manifest.economy.annualEmissionMax) {
 throw Error('Economy V2 reward policy must match the approved prize schedule');
}

export function economyV2RewardRule(id) {
 return rules.get(id) ?? null;
}
