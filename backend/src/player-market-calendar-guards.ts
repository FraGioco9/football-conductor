/** #1068: a confirmed player movement must take effect on its own day, before
 * the calendar freezes the next day's lineups and Training. The same-batch
 * guard also stops an agreement confirmed while the next day is being planned. */
import type {Database,Statement} from './database.ts';
import type {WorldV1} from './types.ts';
import {ApiError} from './errors.ts';
import {abortUnless} from './atomic-guard.ts';

export const marketTick=(world:WorldV1)=>(world.seasonNumber-1)*56+world.day;

/** Agreements of any kind with no receipt yet. Arguments: generation, tick. */
export const DUE_MARKET_AGREEMENTS_SQL=`SELECT a.offer_id FROM player_market_agreements a
 JOIN player_market_offers o ON o.id=a.offer_id
 WHERE o.generation=? AND a.execution_tick<=?
  AND NOT EXISTS(SELECT 1 FROM player_market_receipts r WHERE r.offer_id=a.offer_id)`;

export async function prepareMarketCalendarGuards(db:Database,world:WorldV1):Promise<Statement[]>{
 const condition=`SELECT 1 WHERE NOT EXISTS(${DUE_MARKET_AGREEMENTS_SQL})`,args=[world.generation,marketTick(world)];
 if(!await db.prepare(condition).bind(...args).first())throw new ApiError(409,'market_execution_pending');
 return [abortUnless(db,condition,args)];
}
