// Disposable review fences: fail closed while a checkpoint is incomplete.
// This models a single fenced generation, deliberately blocks reset, and is
// NOT an activation migration. Receipt-specific validation still belongs to
// the atomic writer; these triggers are necessary, not sufficient, for reuse.
export function checkpointFactFences(){
 const g="(SELECT generation FROM world_state WHERE id=1)";
 // Global activation remains conservative (no reset); only the current
 // generation's exact completed tuple can supply the historical coordinates.
 const active='(EXISTS(SELECT 1 FROM pc_review_checkpoints) OR EXISTS(SELECT 1 FROM pc_review_checkpoint_completions))';
 const completed=`FROM pc_review_checkpoints c JOIN pc_review_checkpoint_completions p USING(generation,sequence,digest) WHERE c.generation=${g}`;
 const head=`(SELECT c.checkpoint_json ${completed} ORDER BY c.sequence DESC LIMIT 1)`;
 const high=`(SELECT c.population_high_id ${completed} ORDER BY c.sequence DESC LIMIT 1)`;
 const pending=`EXISTS(SELECT 1 FROM pc_review_checkpoints c WHERE c.generation=${g} AND NOT EXISTS(SELECT 1 FROM pc_review_checkpoint_completions p WHERE p.generation=c.generation AND p.sequence=c.sequence AND p.digest=c.digest))`;
 const blocked=`(NOT EXISTS(SELECT 1 ${completed}) OR ${pending})`;
 const watermark=`json_extract(${head},'$.scope.watermark')`;
 const seal=`json_extract(${head},'$.lastSeal[0]')`;
 const futureOrder=(order:string,gen:string)=>`(${gen}=${g} AND ${order}>${watermark} AND EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=${gen} AND o.operation_order=${order}) AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=${gen} AND c.operation_order=${order}))`;
 const sql:string[]=[];
 const guard=(table:string,event:'INSERT'|'UPDATE'|'DELETE',rule='1')=>sql.push(`CREATE TRIGGER review_fence_${table}_${event.toLowerCase()} BEFORE ${event} ON ${table} WHEN ${active} AND (${blocked} OR (${rule})) BEGIN SELECT RAISE(ABORT,'checkpoint history fence'); END;`);
 const append=(table:string,admission:string)=>{guard(table,'UPDATE');guard(table,'DELETE');guard(table,'INSERT',`(${admission}) IS NOT TRUE`)};
 append('player_contract_clock_operations',`NEW.generation=${g} AND NEW.operation_order>${watermark} AND NEW.operation_order=COALESCE((SELECT MAX(operation_order) FROM player_contract_clock_operations WHERE generation=NEW.generation),0)+1 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations WHERE generation=NEW.generation AND operation_key=NEW.operation_key) AND (NEW.operation_order=1 OR EXISTS(SELECT 1 FROM pc_clock_fact_obligations b JOIN pc_clock_fact_completions c USING(generation,operation_order) WHERE b.generation=NEW.generation AND b.operation_order=NEW.operation_order-1))`);
 append('player_contract_day_cutoffs',`NEW.generation=${g} AND NEW.tick>${seal} AND NEW.tick=1+(SELECT MAX(tick) FROM player_contract_day_cutoffs WHERE generation=NEW.generation) AND NEW.world_revision>(SELECT MAX(world_revision) FROM player_contract_day_cutoffs WHERE generation=NEW.generation)`);
 for(const table of ['pc_clock_fact_obligations','pc_clock_fact_completions'])append(table,`${futureOrder('NEW.operation_order','NEW.generation')} AND NOT EXISTS(SELECT 1 FROM ${table} WHERE generation=NEW.generation AND operation_order=NEW.operation_order)${table==='pc_clock_fact_completions'?' AND EXISTS(SELECT 1 FROM pc_clock_fact_obligations WHERE generation=NEW.generation AND operation_order=NEW.operation_order)':''}`);
 append('pc_contract_term_events',`${futureOrder('NEW.operation_order','NEW.generation')} AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=NEW.generation AND ((operation_order=NEW.operation_order AND contract_id=NEW.contract_id) OR (NEW.kind='renewal' AND kind='renewal' AND successor_contract_id=NEW.successor_contract_id) OR (NEW.kind='renewal_cancel' AND kind='renewal_cancel' AND contract_id=NEW.contract_id AND retracts_renewal_order=NEW.retracts_renewal_order)))`);
 append('player_contract_clock_renewal_overrides',`${futureOrder('NEW.event_order','NEW.generation')} AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides WHERE contract_id=NEW.contract_id)`);
 for(const [table,order,key,legacy,fields] of [
  ['player_signed_contracts','clock_signed_order','signing_key','closed_tick','id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order'],
  ['player_agent_mandates','clock_start_order','acquisition_key','end_tick','id,player_id,world_generation,account_id,start_tick,end_tick,acquired_at_ms,acquisition_key,clock_start_order']
 ] as const){
  guard(table,'DELETE');
  guard(table,'INSERT',`(${futureOrder('NEW.'+order,'NEW.world_generation')} AND NEW.${legacy} IS NULL AND NEW.clock_end_tick IS NULL AND NEW.clock_end_order IS NULL AND NEW.clock_end_event_order IS NULL AND NEW.clock_end_kind IS NULL AND NOT EXISTS(SELECT 1 FROM ${table} WHERE id=NEW.id OR ${key}=NEW.${key})) IS NOT TRUE`);
  const same=fields.split(',').map(c=>`NEW.${c} IS OLD.${c}`).join(' AND ');
  guard(table,'UPDATE',`(${same} AND OLD.${legacy} IS NULL AND OLD.clock_end_event_order IS NULL AND OLD.clock_end_tick IS NULL AND OLD.clock_end_order IS NULL AND OLD.clock_end_kind IS NULL AND NEW.clock_end_tick IS NOT NULL AND NEW.clock_end_order IS NOT NULL AND NEW.clock_end_kind IS NOT NULL AND ${futureOrder('NEW.clock_end_event_order','NEW.world_generation')}) IS NOT TRUE`);
 }
 guard('generated_players','DELETE');
 guard('generated_players','UPDATE','NEW.id IS NOT OLD.id OR NEW.world_generation IS NOT OLD.world_generation OR NEW.batch_id IS NOT OLD.batch_id OR NEW.entry_season IS NOT OLD.entry_season OR NEW.created_at IS NOT OLD.created_at');
 guard('generated_players','INSERT',`(NEW.world_generation=${g} AND NEW.id>${high} AND NOT EXISTS(SELECT 1 FROM generated_players WHERE id=NEW.id OR (batch_id=NEW.batch_id AND id<=${high}))) IS NOT TRUE`);
 // Committed draft provenance is immutable, including uncheckpointed entrants.
 guard('player_generation_drafts','UPDATE',"OLD.status='committed' OR NEW.id IS NOT OLD.id");
 guard('player_generation_drafts','DELETE',"OLD.status='committed'");
 guard('player_generation_drafts','INSERT','EXISTS(SELECT 1 FROM player_generation_drafts WHERE id=NEW.id)');
 for(const table of ['player_contract_clock_epochs','opening_world_runs','admin_operations']){
  guard(table,'UPDATE');guard(table,'DELETE');
  // Only opening evidence is needed here, but the prototype conservatively
  // freezes all opening/epoch inserts and duplicate administrative IDs.
  guard(table,'INSERT',table==='admin_operations'?'EXISTS(SELECT 1 FROM admin_operations WHERE id=NEW.id OR (generation=NEW.generation AND idempotency_key=NEW.idempotency_key))': '1');
 }
 guard('world_state','UPDATE','NEW.id IS NOT OLD.id OR NEW.generation IS NOT OLD.generation OR NEW.revision<OLD.revision');
 guard('world_state','DELETE');guard('world_state','INSERT');
 return sql;
}
