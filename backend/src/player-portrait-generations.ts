/** "Generation in progress" mark on the player's portrait row. No HTTP route and no provider. */
import type {Database} from './database.ts';

export interface PortraitGenerationKey {playerId:number;startedAtMs:number}

/** Refuses while a photo of the same player is already being generated. */
export async function startPortraitGeneration(db:Database,playerId:number,now=Date.now()):Promise<PortraitGenerationKey>{
 const row=await db.prepare(`UPDATE player_portrait_profiles SET generation_started_at_ms=?2
  WHERE player_id=?1 AND status!='approved' AND asset_key IS NULL
  AND generation_started_at_ms IS NULL RETURNING player_id`).bind(playerId,now).first();
 if(!row)throw new Error('portrait_generation_not_started');
 return {playerId,startedAtMs:now};
}

/** Clears only the mark this key opened, never a later one. */
export async function finishPortraitGeneration(db:Database,key:PortraitGenerationKey):Promise<void>{
 const row=await db.prepare(`UPDATE player_portrait_profiles SET generation_started_at_ms=NULL
  WHERE player_id=?1 AND generation_started_at_ms=?2 RETURNING player_id`).bind(key.playerId,key.startedAtMs).first();
 if(!row)throw new Error('portrait_generation_not_found');
}
