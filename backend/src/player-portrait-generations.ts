/** Durable log of photo requests. No HTTP route and no provider: callers open a row before spending. */
import type {Database} from './database.ts';

export interface PortraitGenerationStart {
 worldGeneration:number;playerId:number;provider:string;promptVersion:string;promptSha256:string;actorId:string;
}
export interface PortraitGenerationOutcome {
 state:'ready'|'rejected'|'failed';
 billedMicrousd:number|null;sourceSha256:string|null;webpSha256:string|null;reason:string|null;
}
export interface PortraitGenerationKey {worldGeneration:number;playerId:number;attempt:number}

/** Rejects while another request for the same player is still open. */
export async function startPortraitGeneration(db:Database,s:PortraitGenerationStart,now=Date.now()):Promise<PortraitGenerationKey>{
 const row=await db.prepare(`INSERT INTO player_portrait_generations
  (world_generation,player_id,attempt,state,provider,prompt_version,prompt_sha256,actor_id,started_at_ms)
  SELECT ?1,?2,1+COALESCE(MAX(attempt),0),'started',?3,?4,?5,?6,?7
   FROM player_portrait_generations WHERE world_generation=?1 AND player_id=?2
  RETURNING attempt`)
  .bind(s.worldGeneration,s.playerId,s.provider,s.promptVersion,s.promptSha256,s.actorId,now).first<{attempt:number}>();
 if(!row)throw new Error('portrait_generation_not_started');
 return {worldGeneration:s.worldGeneration,playerId:s.playerId,attempt:row.attempt};
}

export async function finishPortraitGeneration(db:Database,key:PortraitGenerationKey,o:PortraitGenerationOutcome,now=Date.now()):Promise<void>{
 const row=await db.prepare(`UPDATE player_portrait_generations
  SET state=?4,billed_microusd=?5,source_sha256=?6,webp_sha256=?7,reason=?8,finished_at_ms=MAX(started_at_ms,?9)
  WHERE world_generation=?1 AND player_id=?2 AND attempt=?3 RETURNING attempt`)
  .bind(key.worldGeneration,key.playerId,key.attempt,o.state,o.billedMicrousd,o.sourceSha256,o.webpSha256,o.reason,now).first();
 if(!row)throw new Error('portrait_generation_not_found');
}
