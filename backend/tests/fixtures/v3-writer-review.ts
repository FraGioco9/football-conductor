/** Disposable V3-only SQL review. NOT migration or activation SQL.
 * No mixed-version admission, baseline certification, commercial authority,
 * finance, lifecycle or legacy-mode continuity. Install ONLY after seeding
 * the isolated fixture. Existing term event identity/immutability guards,
 * reciprocal FKs, and all unrelated HOLDs remain in force.
 */
const q=(key:string)=>"json_extract(NEW.result_json,'$.request."+key+"')";
const p=(key:string)=>"json_extract(NEW.result_json,'$."+key+"')";
const term=(key:string)=>q('terms.'+key);
const read=(key:string)=>"json_extract(o.result_json,'$."+key+"')";
export const v3WriterReview=[
 // The 0040 unresolved-term uniqueness cannot represent append-only edges.
 // These replacements are deliberately V3-only, never a production cutover.
 'DROP INDEX player_signed_contracts_current',
 ...['player_signed_contracts_insert_guard','player_signed_contracts_clock_hold_insert','player_contract_clock_operations_hold_insert','pc_contract_term_events_hold_insert','pc_clock_fact_obligations_storage_hold_insert','pc_clock_fact_completions_storage_hold_insert'].map(n=>'DROP TRIGGER '+n),
 `CREATE TRIGGER review_v3_receipt_admission BEFORE INSERT ON player_contract_clock_operations BEGIN
 SELECT RAISE(ABORT,'review V3 receipt admission') WHERE
 NEW.kind NOT IN ('renewal','renewal_cancel') OR ${p('schema')} IS NOT 'contract-renewal-facts-v3'
 OR ${q('kind')} IS NOT NEW.kind OR ${q('generation')} IS NOT NEW.generation OR ${q('operationKey')} IS NOT NEW.operation_key
 OR ${p('operationOrder')} IS NOT NEW.operation_order OR ${p('observedTick')} IS NOT NEW.observed_tick
 OR ${p('worldRevision')} IS NOT NEW.world_revision OR ${p('recordedAtMs')} IS NOT NEW.recorded_at_ms
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=NEW.operation_key OR o.operation_order=NEW.operation_order OR json_extract(o.result_json,'$.schema') IS NOT 'contract-renewal-facts-v3'))
 OR NEW.operation_order IS NOT (SELECT COALESCE(MAX(operation_order),0)+1 FROM player_contract_clock_operations WHERE generation=NEW.generation)
 OR NEW.operation_order>128
 OR NOT EXISTS(SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.world_revision AND w.phase='active' AND w.day BETWEEN 1 AND 55
 AND NEW.observed_tick=(w.season_number-1)*56+w.day-1 AND NEW.observed_tick>=e.first_tick
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1))))
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN generated_players g ON g.id=c.player_id AND g.world_generation=c.world_generation
 JOIN player_agent_mandates m ON m.player_id=c.player_id AND m.world_generation=c.world_generation JOIN player_accounts a ON a.id=m.account_id
 WHERE c.id=${q('oldContractId')} AND c.player_id=${q('playerId')} AND c.world_generation=NEW.generation AND c.club_key=${q('clubKey')}
 AND c.start_tick<=NEW.observed_tick AND NEW.observed_tick<c.scheduled_end_tick AND c.closed_tick IS NULL AND c.clock_end_kind IS NULL
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.contract_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=c.world_generation AND z.successor_contract_id=c.id AND z.kind='renewal_cancel')
 AND json_extract(g.payload_json,'$.career_status')='active' AND m.start_tick<=NEW.observed_tick AND m.end_tick IS NULL AND m.clock_end_kind IS NULL
 AND a.status='active' AND a.email_verified_at IS NOT NULL AND (NEW.kind='renewal_cancel' OR m.id=${term('signedMandateId')}))
 OR (NEW.kind='renewal' AND (EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=${p('successorContractId')})
 OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${q('playerId')}
 AND c.closed_tick IS NULL AND c.start_tick>NEW.observed_tick AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND e.successor_contract_id=c.id AND e.kind='renewal_cancel'))))
 OR (NEW.kind='renewal_cancel' AND ( ${q('successorContractId')} IS NOT ${p('successorContractId')} OR NOT EXISTS(
 SELECT 1 FROM player_contract_clock_operations o JOIN pc_contract_term_events e USING(generation,operation_order)
 WHERE o.generation=NEW.generation AND o.operation_order=${q('renewalOrder')} AND o.kind='renewal' AND o.observed_tick=NEW.observed_tick
 AND json_extract(o.result_json,'$.schema')='contract-renewal-facts-v3' AND e.kind='renewal' AND e.contract_id=${q('oldContractId')} AND e.successor_contract_id=${p('successorContractId')})));
 END`,
 `CREATE TRIGGER review_v3_signature_insert BEFORE INSERT ON player_signed_contracts BEGIN
 SELECT RAISE(ABORT,'review V3 signature binding') WHERE EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=NEW.id OR c.signing_key=NEW.signing_key)
 OR NEW.closed_tick IS NOT NULL OR NEW.close_reason IS NOT NULL OR NEW.clock_end_kind IS NOT NULL OR NEW.clock_start_order<>0
 OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.world_generation AND o.operation_order=NEW.clock_signed_order AND o.kind='renewal'
 AND ${read('successorContractId')}=NEW.id AND ${read('request.playerId')}=NEW.player_id AND ${read('request.clubKey')}=NEW.club_key
 AND NEW.signed_at_ms=o.recorded_at_ms AND NEW.start_tick=o.observed_tick+1 AND NEW.signing_key='pc-clock:'||o.generation||':'||o.operation_order||':term'
 AND NEW.duration_seasons=${read('request.terms.durationSeasons')} AND NEW.annual_salary_cc=${read('request.terms.annualSalaryCc')}
 AND NEW.minimum_cc=${read('request.terms.minimumCc')} AND NEW.reference_cc=${read('request.terms.referenceCc')} AND NEW.maximum_cc=${read('request.terms.maximumCc')}
 AND NEW.policy_version=${read('request.terms.policyVersion')} AND NEW.signed_mandate_id=${read('request.terms.signedMandateId')} AND NEW.ai_demand_cc IS NULL);
 END`,
 "CREATE TRIGGER review_v3_signature_update BEFORE UPDATE ON player_signed_contracts BEGIN SELECT RAISE(ABORT,'review V3 immutable signature'); END",
 `CREATE TRIGGER review_v3_event_binding BEFORE INSERT ON pc_contract_term_events BEGIN
 SELECT RAISE(ABORT,'review V3 event binding') WHERE NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o
 WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND o.kind=NEW.kind
 AND ${read('request.oldContractId')}=NEW.contract_id AND ${read('successorContractId')}=NEW.successor_contract_id
 AND NEW.retracts_renewal_order IS ${read('request.renewalOrder')});
 END`,
 ...['pc_clock_fact_obligations','pc_clock_fact_completions'].map(table=>`CREATE TRIGGER review_v3_${table}_insert BEFORE INSERT ON ${table} BEGIN
 SELECT RAISE(ABORT,'review V3 pair binding') WHERE EXISTS(SELECT 1 FROM ${table} x WHERE x.generation=NEW.generation AND x.operation_order=NEW.operation_order)
 OR (SELECT COUNT(*) FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)<>1;
 END`),
 `CREATE TRIGGER review_v3_writer AFTER INSERT ON player_contract_clock_operations BEGIN
 INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,clock_signed_order,clock_start_order)
 SELECT ${p('successorContractId')},${q('playerId')},NEW.generation,${q('clubKey')},NEW.recorded_at_ms,NEW.observed_tick+1,${term('durationSeasons')},((NEW.observed_tick+1)/56+${term('durationSeasons')})*56,${term('annualSalaryCc')},${term('minimumCc')},${term('referenceCc')},${term('maximumCc')},${term('policyVersion')},${term('signedMandateId')},NULL,'pc-clock:'||NEW.generation||':'||NEW.operation_order||':term',NEW.operation_order,0 WHERE NEW.kind='renewal';
 INSERT INTO pc_contract_term_events(generation,operation_order,contract_id,kind,effective_tick,effective_order,successor_contract_id,retracts_renewal_order)
 VALUES(NEW.generation,NEW.operation_order,${q('oldContractId')},NEW.kind,CASE WHEN NEW.kind='renewal' THEN NEW.observed_tick+1 ELSE NEW.observed_tick END,CASE WHEN NEW.kind='renewal' THEN 0 ELSE NEW.operation_order END,${p('successorContractId')},${q('renewalOrder')});
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 END`
];

// Disposable bounded dispatch: V2 mandate acquisition only, alongside
// V3 renewal/retraction. Not the complete ordinary writer, not a cutover.
// Reuse the V3 guard bodies, with disjoint version predicates. Retain all
// unrelated HOLDs and reciprocal receipt/fact FKs.
export function boundedMixedWriterReview(){
 const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
 const v3="json_extract(NEW.result_json,'$.schema') IS 'contract-renewal-facts-v3'";
 const v2History="o.kind='mandate_acquire' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const oldHistory="json_extract(o.result_json,'$.schema') IS NOT 'contract-renewal-facts-v3'";
 const v2Pair=`EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${v2History})`;
 const v3Pair="(SELECT COUNT(*) FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)<>1";
 const acquireInvalid=`(SELECT COUNT(*) FROM player_agent_mandates m JOIN player_contract_clock_operations o ON o.generation=m.world_generation AND o.operation_order=m.clock_start_order WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order
 AND m.player_id=json_extract(o.result_json,'$.playerId') AND m.account_id=json_extract(o.result_json,'$.newMandate[1]') AND m.start_tick=o.observed_tick
 AND m.acquired_at_ms=o.recorded_at_ms AND m.acquisition_key=json_extract(o.result_json,'$.acquisitionKey') AND m.end_tick IS NULL AND m.clock_end_kind IS NULL)<>1
 OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)`;
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('mixed review SQL anchor '+a);return s.replace(a,b)};
 const common=v3WriterReview.map(s=>{
  if(s.startsWith('CREATE TRIGGER review_v3_receipt_admission '))return exact(exact(s,'BEFORE INSERT ON player_contract_clock_operations BEGIN','BEFORE INSERT ON player_contract_clock_operations WHEN '+v3+' BEGIN'),oldHistory,'('+oldHistory+' AND NOT ('+v2History+'))');
  if(s.startsWith('CREATE TRIGGER review_v3_writer '))return exact(s,'AFTER INSERT ON player_contract_clock_operations BEGIN','AFTER INSERT ON player_contract_clock_operations WHEN '+v3+' BEGIN');
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_'))return exact(s,'OR '+v3Pair,'OR (CASE WHEN '+v2Pair+' THEN ('+acquireInvalid+') ELSE ('+v3Pair+') END)');
  return s;
 });
 return [...common,
 'DROP TRIGGER player_agent_mandates_clock_hold_insert',
 `CREATE TRIGGER review_mixed_dispatch BEFORE INSERT ON player_contract_clock_operations BEGIN
 SELECT RAISE(ABORT,'mixed review unsupported version/kind') WHERE NOT ((${v3} AND NEW.kind IN ('renewal','renewal_cancel')) OR (${v2} AND NEW.kind='mandate_acquire'));
 END`,
 `CREATE TRIGGER review_mixed_v2_admission BEFORE INSERT ON player_contract_clock_operations WHEN ${v2} BEGIN
 SELECT RAISE(ABORT,'mixed V2 acquisition admission') WHERE
 NEW.kind IS NOT 'mandate_acquire' OR ${p('kind')} IS NOT NEW.kind OR ${p('generation')} IS NOT NEW.generation
 OR ${p('operationOrder')} IS NOT NEW.operation_order OR ${p('observedTick')} IS NOT NEW.observed_tick OR ${p('worldRevision')} IS NOT NEW.world_revision
 OR (SELECT COUNT(*) FROM json_each(NEW.result_json))<>16
 OR json_type(NEW.result_json,'$.playerId') IS NOT 'integer' OR ${p('playerId')}<1
 OR json_type(NEW.result_json,'$.consentDigest') IS NOT 'text' OR length(${p('consentDigest')})<>64 OR ${p('consentDigest')} GLOB '*[^0-9a-f]*'
 OR ${['oldContractId','oldMandateId','termClosure','mandateClosure','newTerm','signingKey'].map(k=>"json_type(NEW.result_json,'$."+k+"') IS NOT 'null'").join(' OR ')}
 OR json_type(NEW.result_json,'$.newMandate') IS NOT 'array' OR json_array_length(${p('newMandate')})<>3
 OR ${p('newMandate[0]')} IS NOT ${p('playerId')} OR json_type(NEW.result_json,'$.newMandate[1]') IS NOT 'text' OR length(${p('newMandate[1]')}) NOT BETWEEN 1 AND 240
 OR ${p('newMandate[2]')} IS NOT NEW.observed_tick OR ${p('acquisitionKey')} IS NOT ('pc-clock:'||NEW.generation||':'||NEW.operation_order||':mandate')
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=NEW.operation_key OR o.operation_order=NEW.operation_order OR NOT ((${v2History}) OR json_extract(o.result_json,'$.schema') IS 'contract-renewal-facts-v3')))
 OR NEW.operation_order IS NOT (SELECT COALESCE(MAX(operation_order),0)+1 FROM player_contract_clock_operations WHERE generation=NEW.generation) OR NEW.operation_order>128
 OR NOT EXISTS(SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.world_revision AND w.phase='active' AND w.day BETWEEN 1 AND 55 AND NEW.observed_tick=(w.season_number-1)*56+w.day-1 AND NEW.observed_tick>=e.first_tick
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1))))
 OR NOT EXISTS(SELECT 1 FROM generated_players g JOIN player_accounts a ON a.id=${p('newMandate[1]')} WHERE g.world_generation=NEW.generation AND g.id=${p('playerId')} AND json_extract(g.payload_json,'$.career_status')='active' AND a.status='active' AND a.email_verified_at IS NOT NULL)
 OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND m.player_id=${p('playerId')});
 END`,
 `CREATE TRIGGER review_mixed_mandate_binding BEFORE INSERT ON player_agent_mandates BEGIN
 SELECT RAISE(ABORT,'mixed V2 mandate binding') WHERE NEW.end_tick IS NOT NULL OR NEW.clock_end_kind IS NOT NULL OR NEW.clock_end_tick IS NOT NULL OR NEW.clock_end_order IS NOT NULL OR NEW.clock_end_event_order IS NOT NULL
 OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.id=NEW.id OR m.acquisition_key=NEW.acquisition_key OR (m.world_generation=NEW.world_generation AND m.player_id=NEW.player_id))
 OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.world_generation AND o.operation_order=NEW.clock_start_order AND ${v2History}
 AND ${read('playerId')}=NEW.player_id AND ${read('newMandate[1]')}=NEW.account_id AND NEW.start_tick=o.observed_tick AND NEW.acquired_at_ms=o.recorded_at_ms AND NEW.acquisition_key=${read('acquisitionKey')}
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order));
 END`,
 "CREATE TRIGGER review_mixed_mandate_immutable BEFORE UPDATE ON player_agent_mandates BEGIN SELECT RAISE(ABORT,'mixed review immutable mandate'); END",
 "CREATE TRIGGER review_mixed_mandate_delete BEFORE DELETE ON player_agent_mandates BEGIN SELECT RAISE(ABORT,'mixed review immutable mandate'); END",
 `CREATE TRIGGER review_mixed_v2_writer AFTER INSERT ON player_contract_clock_operations WHEN ${v2} BEGIN
 INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key,clock_start_order)
 VALUES(${p('playerId')},NEW.generation,${p('newMandate[1]')},NEW.observed_tick,NEW.recorded_at_ms,${p('acquisitionKey')},NEW.operation_order);
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 END`];
}

// Extension of the certified bounded mixed fixture, not a live migration.
// Existing acquisition and V3 dispatch remain separately exercised.
// Only post-epoch mandate transfer is added; legacy routing is still HOLD.
export function boundedMixedMandateTransferReview(){
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('transfer review SQL anchor '+a);return s.replace(a,b)};
 const v2History="o.kind IN ('mandate_acquire','mandate_transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const oldHistory="o.kind='mandate_acquire' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const closure="json_extract(o.result_json,'$.mandateClosure.id')";
 const active="m.end_tick IS NULL AND m.clock_end_kind IS NULL";
 const fields=['id','player_id','world_generation','account_id','start_tick','end_tick','acquired_at_ms','acquisition_key','clock_start_order'];
 const pairClosure=`(SELECT COUNT(*) FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND m.clock_end_event_order=NEW.operation_order) IS NOT
 (SELECT CASE WHEN o.kind='mandate_transfer' THEN 1 ELSE 0 END FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND o.kind='mandate_transfer'
 AND NOT EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.id=${closure} AND m.player_id=${read('playerId')} AND m.world_generation=o.generation AND m.end_tick IS NULL
 AND m.clock_end_tick=o.observed_tick AND m.clock_end_order=o.operation_order AND m.clock_end_event_order=o.operation_order AND m.clock_end_kind='transfer'))`;
 const current=`SELECT 1 FROM player_agent_mandates m JOIN player_accounts a ON a.id=m.account_id WHERE m.world_generation=NEW.generation AND m.player_id=${p('playerId')} AND m.id=${p('oldMandateId')} AND ${active} AND (m.start_tick,m.clock_start_order)<(NEW.observed_tick,NEW.operation_order) AND a.status='active' AND a.email_verified_at IS NOT NULL AND m.account_id IS NOT ${p('newMandate[1]')}`;
 const transferShape=`json_type(NEW.result_json,'$.oldMandateId') IS NOT 'integer' OR ${p('oldMandateId')}<1 OR json_type(NEW.result_json,'$.mandateClosure') IS NOT 'object'
 OR (SELECT COUNT(*) FROM json_each(${p('mandateClosure')}))<>4 OR ${p('mandateClosure.id')} IS NOT ${p('oldMandateId')} OR ${p('mandateClosure.tick')} IS NOT NEW.observed_tick OR ${p('mandateClosure.order')} IS NOT NEW.operation_order OR ${p('mandateClosure.kind')} IS NOT 'transfer' OR NOT EXISTS(${current})`;
 const common=boundedMixedWriterReview().map(s=>{
  if(s.includes(oldHistory))s=exact(s,oldHistory,v2History);
  if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,"NEW.kind='mandate_acquire'","NEW.kind IN ('mandate_acquire','mandate_transfer')");
  if(s.startsWith('CREATE TRIGGER review_mixed_v2_admission ')){
   s=exact(s,"NEW.kind IS NOT 'mandate_acquire'","NEW.kind NOT IN ('mandate_acquire','mandate_transfer')");
   for(const k of ['oldMandateId','mandateClosure'])s=exact(s," OR json_type(NEW.result_json,'$."+k+"') IS NOT 'null'","");
   return exact(s,`OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND m.player_id=${p('playerId')});`,`OR (NEW.kind='mandate_acquire' AND (json_type(NEW.result_json,'$.oldMandateId') IS NOT 'null' OR json_type(NEW.result_json,'$.mandateClosure') IS NOT 'null' OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND m.player_id=${p('playerId')})))
 OR (NEW.kind='mandate_transfer' AND (${transferShape}));`);
  }
  if(s.startsWith('CREATE TRIGGER review_mixed_mandate_binding '))return exact(s,'(m.world_generation=NEW.world_generation AND m.player_id=NEW.player_id)','(m.world_generation=NEW.world_generation AND m.player_id=NEW.player_id AND m.end_tick IS NULL AND m.clock_end_kind IS NULL)');
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_'))return exact(s,"AND m.end_tick IS NULL AND m.clock_end_kind IS NULL)<>1","AND m.end_tick IS NULL AND m.clock_end_kind IS NULL)<>1 OR "+pairClosure);
  if(s.startsWith('CREATE TRIGGER review_mixed_mandate_immutable '))return `CREATE TRIGGER review_mixed_mandate_immutable BEFORE UPDATE ON player_agent_mandates BEGIN
 SELECT RAISE(ABORT,'mixed review immutable mandate') WHERE ${fields.map(k=>'NEW.'+k+' IS NOT OLD.'+k).join(' OR ')}
 OR OLD.end_tick IS NOT NULL OR OLD.clock_end_kind IS NOT NULL OR OLD.clock_end_tick IS NOT NULL OR OLD.clock_end_order IS NOT NULL OR OLD.clock_end_event_order IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=OLD.world_generation AND o.operation_order=NEW.clock_end_event_order AND o.kind='mandate_transfer' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'
 AND ${closure}=OLD.id AND ${read('playerId')}=OLD.player_id AND NEW.clock_end_tick=o.observed_tick AND NEW.clock_end_order=o.operation_order AND NEW.clock_end_kind='transfer'
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order));
 END`;
  if(s.startsWith('CREATE TRIGGER review_mixed_v2_writer '))return exact(s,' INSERT INTO player_agent_mandates(', ` UPDATE player_agent_mandates SET clock_end_tick=NEW.observed_tick,clock_end_order=NEW.operation_order,clock_end_event_order=NEW.operation_order,clock_end_kind='transfer' WHERE NEW.kind='mandate_transfer' AND id=${p('oldMandateId')} AND world_generation=NEW.generation AND player_id=${p('playerId')};
 INSERT INTO player_agent_mandates(`);
  return s;
 });
 return [
 'DROP INDEX player_agent_mandates_current',
 'CREATE UNIQUE INDEX review_mixed_mandates_current ON player_agent_mandates(player_id) WHERE end_tick IS NULL AND clock_end_kind IS NULL',
 'DROP TRIGGER player_agent_mandates_insert_guard',
 'DROP TRIGGER player_agent_mandates_close_only',
 'DROP TRIGGER player_agent_mandates_clock_hold_update',
 ...common];
}

// Disposable increment: first-ever signing of a free agent (human or AI).
// Re-signing after a historical term, other closures, legacy routing and
// commercial authority remain HOLD. No deployed trigger changes.
export function boundedMixedFreeAgentReview(){
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('free-agent review SQL anchor '+a);return s.replace(a,b)};
 const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
 const sign=v2+" AND NEW.kind='free_agent_sign'";
 const oldHistory="o.kind IN ('mandate_acquire','mandate_transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const history="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const isSign="o.kind='free_agent_sign' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const signPair=`EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isSign})`;
 const nt=(i:number)=>p('newTerm['+i+']'),rt=(i:number)=>read('newTerm['+i+']');
 const columns=['player_id','club_key','start_tick','clock_start_order','duration_seasons','scheduled_end_tick','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id','ai_demand_cc'];
 const termMatch=(alias:string)=>columns.map((col,i)=>alias+'.'+col+' IS '+rt(i)).join(' AND ');
 const source=`SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.world_generation AND o.operation_order=NEW.clock_signed_order AND ${isSign}
 AND ${termMatch('NEW')} AND NEW.signed_at_ms=o.recorded_at_ms AND NEW.signing_key=${read('signingKey')}
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)`;
 const pairInvalid=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_signed_order=NEW.operation_order)<>1
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_signed_order
 WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isSign} AND ${termMatch('c')} AND c.signing_key=${read('signingKey')} AND c.signed_at_ms=o.recorded_at_ms AND c.closed_tick IS NULL AND c.clock_end_kind IS NULL)
 OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_end_event_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=NEW.generation AND x.event_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND (m.clock_start_order=NEW.operation_order OR m.clock_end_event_order=NEW.operation_order))`;
 const common=boundedMixedMandateTransferReview().map(s=>{
  if(s.startsWith('CREATE TRIGGER review_v3_receipt_admission ')||s.startsWith('CREATE TRIGGER review_mixed_v2_admission '))s=exact(s,oldHistory,history);
  if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,"NEW.kind IN ('mandate_acquire','mandate_transfer')","NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign')");
  if(s.startsWith('CREATE TRIGGER review_mixed_v2_admission ')||s.startsWith('CREATE TRIGGER review_mixed_v2_writer '))return exact(s,'WHEN '+v2+' BEGIN','WHEN '+v2+" AND NEW.kind IN ('mandate_acquire','mandate_transfer') BEGIN");
  if(s.startsWith('CREATE TRIGGER review_v3_signature_insert ')){
   s=exact(s,'OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o','OR (NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o');
   return exact(s,'AND NEW.ai_demand_cc IS NULL);','AND NEW.ai_demand_cc IS NULL) AND NOT EXISTS('+source+'));');
  }
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_')){
   const marker='OR (CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o';
   return exact(s,marker,'OR (CASE WHEN '+signPair+' THEN ('+pairInvalid+') WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o');
  }
  return s;
 });
 const country=`substr(${nt(1)},1,instr(${nt(1)},'-')-1)`,number=`substr(${nt(1)},instr(${nt(1)},'-')+1)`;
 const activeMandate=`m.world_generation=NEW.generation AND m.player_id=${p('playerId')} AND m.end_tick IS NULL AND m.clock_end_kind IS NULL AND (m.start_tick,m.clock_start_order)<(NEW.observed_tick,NEW.operation_order)`;
 return [...common,
 `CREATE TRIGGER review_mixed_free_agent_admission BEFORE INSERT ON player_contract_clock_operations WHEN ${sign} BEGIN
 SELECT RAISE(ABORT,'mixed V2 first signing admission') WHERE
 ${p('kind')} IS NOT NEW.kind OR ${p('generation')} IS NOT NEW.generation OR ${p('operationOrder')} IS NOT NEW.operation_order OR ${p('observedTick')} IS NOT NEW.observed_tick OR ${p('worldRevision')} IS NOT NEW.world_revision
 OR (SELECT COUNT(*) FROM json_each(NEW.result_json))<>16 OR json_type(NEW.result_json,'$.playerId') IS NOT 'integer' OR ${p('playerId')}<1
 OR json_type(NEW.result_json,'$.consentDigest') IS NOT 'text' OR length(${p('consentDigest')})<>64 OR ${p('consentDigest')} GLOB '*[^0-9a-f]*'
 OR ${['oldContractId','oldMandateId','termClosure','mandateClosure','newMandate','acquisitionKey'].map(k=>"json_type(NEW.result_json,'$."+k+"') IS NOT 'null'").join(' OR ')}
 OR json_type(NEW.result_json,'$.newTerm') IS NOT 'array' OR json_array_length(${p('newTerm')})<>13
 OR ${[0,2,3,4,5,6,7,8,9].map(i=>"json_type(NEW.result_json,'$.newTerm["+i+"]') IS NOT 'integer'").join(' OR ')}
 OR ${nt(0)} IS NOT ${p('playerId')} OR json_type(NEW.result_json,'$.newTerm[1]') IS NOT 'text'
 OR ${country} NOT IN ('IT','ENG','ES','DE','FR','PT','NL','BR') OR CAST(${number} AS INTEGER) NOT BETWEEN 1 AND 40 OR CAST(CAST(${number} AS INTEGER) AS TEXT) IS NOT ${number}
 OR ${nt(2)} IS NOT NEW.observed_tick+1 OR ${nt(3)} IS NOT 0 OR ${nt(4)} NOT BETWEEN 1 AND 3 OR ${nt(5)} IS NOT ((${nt(2)}/56)+${nt(4)})*56
 OR ${nt(7)} NOT IN (20,40) OR ${nt(8)}<${nt(7)} OR ${nt(9)} IS NOT 2*${nt(8)} OR ${nt(9)}>1000000000000 OR ${nt(6)} NOT BETWEEN ${nt(7)} AND ${nt(9)}
 OR ${nt(10)} IS NOT 'contract-draft-v1' OR ${p('signingKey')} IS NOT ('pc-clock:'||NEW.generation||':'||NEW.operation_order||':term')
 OR NOT ((json_type(NEW.result_json,'$.newTerm[11]') IS 'null' AND json_type(NEW.result_json,'$.newTerm[12]') IS 'integer' AND ${nt(12)}=${nt(6)} AND ${nt(12)}=(5*${nt(8)}+3)/4
 AND NOT EXISTS(SELECT 1 FROM player_agent_mandates m WHERE ${activeMandate}))
 OR (json_type(NEW.result_json,'$.newTerm[11]') IS 'integer' AND json_type(NEW.result_json,'$.newTerm[12]') IS 'null'
 AND EXISTS(SELECT 1 FROM player_agent_mandates m JOIN player_accounts a ON a.id=m.account_id WHERE ${activeMandate} AND m.id=${nt(11)} AND a.status='active' AND a.email_verified_at IS NOT NULL)))
 OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=NEW.operation_key OR o.operation_order=NEW.operation_order OR NOT ((${history}) OR json_extract(o.result_json,'$.schema') IS 'contract-renewal-facts-v3')))
 OR NEW.operation_order IS NOT (SELECT COALESCE(MAX(operation_order),0)+1 FROM player_contract_clock_operations WHERE generation=NEW.generation) OR NEW.operation_order>128
 OR NOT EXISTS(SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.world_revision AND w.phase='active' AND w.day BETWEEN 1 AND 55 AND NEW.observed_tick=(w.season_number-1)*56+w.day-1 AND NEW.observed_tick>=e.first_tick
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1))))
 OR NOT EXISTS(SELECT 1 FROM generated_players g WHERE g.world_generation=NEW.generation AND g.id=${p('playerId')} AND json_extract(g.payload_json,'$.career_status')='active');
 END`,
 `CREATE TRIGGER review_mixed_free_agent_writer AFTER INSERT ON player_contract_clock_operations WHEN ${sign} BEGIN
 INSERT INTO player_signed_contracts(${columns.join(',')},world_generation,signed_at_ms,signing_key,clock_signed_order)
 VALUES(${columns.map((_,i)=>nt(i)).join(',')},NEW.generation,NEW.recorded_at_ms,${p('signingKey')},NEW.operation_order);
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 END`];
}

// Disposable increment: consensual release of a single original term,
// then re-signing after that exact ordered release. No renewal override,
// V3 lineage closure, general historical re-signing or legacy routing.
export function boundedMixedReleaseReview(){
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('release review SQL anchor '+a);return s.replace(a,b)};
 const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
 const release=v2+" AND NEW.kind='mutual_release'";
 const oldHistory="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const history="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const isRelease="o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const releasePair=`EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isRelease})`;
 const fields=['id','player_id','world_generation','club_key','signed_at_ms','start_tick','duration_seasons','scheduled_end_tick','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id','ai_demand_cc','signing_key','closed_tick','close_reason','clock_signed_order','clock_start_order'];
 const pairInvalid=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_end_event_order=NEW.operation_order)<>1
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_end_event_order
 WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isRelease} AND c.id=${read('oldContractId')} AND c.player_id=${read('playerId')}
 AND c.clock_end_kind='release' AND c.clock_end_tick=o.observed_tick AND c.clock_end_order=o.operation_order AND c.closed_tick IS NULL AND c.close_reason IS NULL)
 OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_signed_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=NEW.generation AND x.event_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND (m.clock_start_order=NEW.operation_order OR m.clock_end_event_order=NEW.operation_order))`;
 const closedOriginal=`c.world_generation=NEW.generation AND c.clock_signed_order=0 AND c.clock_start_order=0 AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_kind='release' AND c.clock_end_tick<=NEW.observed_tick AND c.clock_end_event_order<NEW.operation_order AND EXISTS(SELECT 1 FROM player_contract_clock_operations o JOIN pc_clock_fact_completions f USING(generation,operation_order) WHERE o.generation=c.world_generation AND o.operation_order=c.clock_end_event_order AND ${isRelease} AND ${read('oldContractId')}=c.id AND ${read('playerId')}=c.player_id AND c.clock_end_tick=o.observed_tick AND c.clock_end_order=o.operation_order)`;
 const common=boundedMixedFreeAgentReview().map(s=>{
  if(s.startsWith('CREATE TRIGGER review_v3_receipt_admission ')||s.startsWith('CREATE TRIGGER review_mixed_v2_admission ')||s.startsWith('CREATE TRIGGER review_mixed_free_agent_admission '))s=exact(s,oldHistory,history);
  if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,"NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign')","NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release')");
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_')){
   const marker='OR (CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o';
   return exact(s,marker,'OR (CASE WHEN '+releasePair+' THEN ('+pairInvalid+') WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o');
  }
  if(s.startsWith('CREATE TRIGGER review_mixed_free_agent_admission '))return exact(s,`OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})`,`OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})>1
 OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.player_id=${p('playerId')} AND NOT (${closedOriginal}))`);
  if(s.startsWith('CREATE TRIGGER review_v3_signature_update '))return `CREATE TRIGGER review_v3_signature_update BEFORE UPDATE ON player_signed_contracts BEGIN
 SELECT RAISE(ABORT,'mixed release immutable signature') WHERE ${fields.map(k=>'NEW.'+k+' IS NOT OLD.'+k).join(' OR ')}
 OR OLD.clock_signed_order<>0 OR OLD.clock_start_order<>0 OR OLD.closed_tick IS NOT NULL OR OLD.clock_end_kind IS NOT NULL OR OLD.clock_end_tick IS NOT NULL OR OLD.clock_end_order IS NOT NULL OR OLD.clock_end_event_order IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=OLD.world_generation AND o.operation_order=NEW.clock_end_event_order AND ${isRelease}
 AND ${read('oldContractId')}=OLD.id AND ${read('playerId')}=OLD.player_id AND NEW.clock_end_tick=o.observed_tick AND NEW.clock_end_order=o.operation_order AND NEW.clock_end_kind='release'
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions f WHERE f.generation=o.generation AND f.operation_order=o.operation_order));
 END`;
  return s;
 });
 return [
 'DROP TRIGGER player_signed_contracts_close_only',
 'DROP TRIGGER player_signed_contracts_clock_hold_update',
 ...common,
 `CREATE TRIGGER review_mixed_release_admission BEFORE INSERT ON player_contract_clock_operations WHEN ${release} BEGIN
 SELECT RAISE(ABORT,'mixed V2 original release admission') WHERE
 ${p('kind')} IS NOT NEW.kind OR ${p('generation')} IS NOT NEW.generation OR ${p('operationOrder')} IS NOT NEW.operation_order OR ${p('observedTick')} IS NOT NEW.observed_tick OR ${p('worldRevision')} IS NOT NEW.world_revision
 OR (SELECT COUNT(*) FROM json_each(NEW.result_json))<>16 OR json_type(NEW.result_json,'$.playerId') IS NOT 'integer' OR ${p('playerId')}<1
 OR json_type(NEW.result_json,'$.consentDigest') IS NOT 'text' OR length(${p('consentDigest')})<>64 OR ${p('consentDigest')} GLOB '*[^0-9a-f]*'
 OR ${['oldMandateId','mandateClosure','newTerm','newMandate','signingKey','acquisitionKey'].map(k=>"json_type(NEW.result_json,'$."+k+"') IS NOT 'null'").join(' OR ')}
 OR json_type(NEW.result_json,'$.oldContractId') IS NOT 'integer' OR ${p('oldContractId')}<1 OR json_type(NEW.result_json,'$.termClosure') IS NOT 'object'
 OR (SELECT COUNT(*) FROM json_each(${p('termClosure')}))<>5 OR ${p('termClosure.id')} IS NOT ${p('oldContractId')} OR ${p('termClosure.tick')} IS NOT NEW.observed_tick OR ${p('termClosure.order')} IS NOT NEW.operation_order OR ${p('termClosure.kind')} IS NOT 'release' OR ${p('termClosure.storage')} IS NOT 'primary'
 OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})<>1
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN generated_players g ON g.id=c.player_id AND g.world_generation=c.world_generation
 WHERE c.id=${p('oldContractId')} AND c.player_id=${p('playerId')} AND c.world_generation=NEW.generation AND c.clock_signed_order=0 AND c.clock_start_order=0
 AND c.start_tick<=NEW.observed_tick AND c.scheduled_end_tick>NEW.observed_tick AND c.closed_tick IS NULL AND c.clock_end_kind IS NULL AND json_extract(g.payload_json,'$.career_status')='active'
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND (e.contract_id=c.id OR e.successor_contract_id=c.id))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=c.world_generation AND x.contract_id=c.id))
 OR EXISTS(SELECT 1 FROM player_agent_mandates m LEFT JOIN player_accounts a ON a.id=m.account_id WHERE m.world_generation=NEW.generation AND m.player_id=${p('playerId')} AND m.end_tick IS NULL AND m.clock_end_kind IS NULL AND (a.status IS NOT 'active' OR a.email_verified_at IS NULL))
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=NEW.operation_key OR o.operation_order=NEW.operation_order OR NOT ((${history}) OR json_extract(o.result_json,'$.schema') IS 'contract-renewal-facts-v3')))
 OR NEW.operation_order IS NOT (SELECT COALESCE(MAX(operation_order),0)+1 FROM player_contract_clock_operations WHERE generation=NEW.generation) OR NEW.operation_order>128
 OR NOT EXISTS(SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.world_revision AND w.phase='active' AND w.day BETWEEN 1 AND 55 AND NEW.observed_tick=(w.season_number-1)*56+w.day-1 AND NEW.observed_tick>=e.first_tick
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1))));
 END`,
 `CREATE TRIGGER review_mixed_release_writer AFTER INSERT ON player_contract_clock_operations WHEN ${release} BEGIN
 UPDATE player_signed_contracts SET clock_end_tick=NEW.observed_tick,clock_end_order=NEW.operation_order,clock_end_event_order=NEW.operation_order,clock_end_kind='release' WHERE id=${p('oldContractId')} AND world_generation=NEW.generation AND player_id=${p('playerId')};
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 END`];
}

// Disposable increment: atomic original-term transfer and immediate V2
// successor. V3 lineage closures, override and general transfer history HOLD.
export function boundedMixedClubTransferReview(){
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('club transfer review SQL anchor '+a);return s.replace(a,b)};
 const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
 const transfer=v2+" AND NEW.kind='transfer'";
 const oldHistory="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const history="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const isTransfer="o.kind='transfer' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const transferPair=`EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isTransfer})`;
 const nt=(i:number)=>p('newTerm['+i+']'),rt=(i:number)=>read('newTerm['+i+']');
 const columns=['player_id','club_key','start_tick','clock_start_order','duration_seasons','scheduled_end_tick','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id','ai_demand_cc'];
 const termMatch=(alias:string)=>columns.map((col,i)=>alias+'.'+col+' IS '+rt(i)).join(' AND ');
 const pairInvalid=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_signed_order=NEW.operation_order)<>1
 OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_end_event_order=NEW.operation_order)<>1
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_signed_order
 JOIN player_signed_contracts predecessor ON predecessor.world_generation=o.generation AND predecessor.id=${read('oldContractId')}
 WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isTransfer} AND ${termMatch('c')}
 AND c.signing_key=${read('signingKey')} AND c.signed_at_ms=o.recorded_at_ms AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_kind IS NULL
 AND predecessor.player_id=c.player_id AND predecessor.club_key<>c.club_key AND predecessor.clock_end_kind='transfer'
 AND predecessor.clock_end_tick=o.observed_tick AND predecessor.clock_end_order=o.operation_order AND predecessor.clock_end_event_order=o.operation_order
 AND predecessor.closed_tick IS NULL AND predecessor.close_reason IS NULL)
 OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=NEW.generation AND x.event_order=NEW.operation_order)
 OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND (m.clock_start_order=NEW.operation_order OR m.clock_end_event_order=NEW.operation_order))`;
 const common=boundedMixedReleaseReview().map(s=>{
  if(['review_v3_receipt_admission','review_mixed_v2_admission','review_mixed_free_agent_admission','review_mixed_release_admission'].some(n=>s.startsWith('CREATE TRIGGER '+n+' ')))s=exact(s,oldHistory,history);
  if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,"NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release')","NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer')");
  if(s.startsWith('CREATE TRIGGER review_v3_signature_insert ')){
   s=exact(s,'OR NEW.clock_start_order<>0','OR (NEW.clock_start_order<>0 AND NEW.clock_start_order IS NOT NEW.clock_signed_order)');
   s=exact(s,"AND o.kind='renewal'","AND o.kind='renewal' AND NEW.clock_start_order=0");
   return exact(s,"o.kind='free_agent_sign' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'","o.kind IN ('free_agent_sign','transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'");
  }
  if(s.startsWith('CREATE TRIGGER review_v3_signature_update ')){
   s=exact(s,"o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'","o.kind IN ('mutual_release','transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'");
   return exact(s,"NEW.clock_end_kind='release'","NEW.clock_end_kind=CASE WHEN o.kind='transfer' THEN 'transfer' ELSE 'release' END");
  }
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_')){
   const marker='OR (CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o';
   return exact(s,marker,'OR (CASE WHEN '+transferPair+' THEN ('+pairInvalid+') WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o');
  }
  return s;
 });
 // Reuse the complete independently reviewed release and signing admission
 // predicates, changing only operation-specific shape, time and predecessor.
 const find=(name:string)=>{const a=common.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('transfer missing source '+name);return a[0]};
 let close=find('review_mixed_release_admission');
 close=exact(close,'review_mixed_release_admission','review_mixed_transfer_close_admission');
 close=exact(close,v2+" AND NEW.kind='mutual_release' BEGIN",transfer+' BEGIN');
 for(const k of ['newTerm','signingKey'])close=exact(close," OR json_type(NEW.result_json,'$."+k+"') IS NOT 'null'","");
 close=exact(close,`${p('termClosure.kind')} IS NOT 'release'`,`${p('termClosure.kind')} IS NOT 'transfer'`);
 close=exact(close,`AND c.start_tick<=NEW.observed_tick`,`AND c.club_key IS NOT ${nt(1)} AND c.start_tick<=NEW.observed_tick`);
 close=exact(close,'AND w.day BETWEEN 1 AND 55','AND (w.day BETWEEN 1 AND 12 OR w.day BETWEEN 32 AND 34)');
 let sign=find('review_mixed_free_agent_admission');
 sign=exact(sign,'review_mixed_free_agent_admission','review_mixed_transfer_sign_admission');
 sign=exact(sign,v2+" AND NEW.kind='free_agent_sign' BEGIN",transfer+' BEGIN');
 for(const k of ['oldContractId','termClosure'])sign=exact(sign," OR json_type(NEW.result_json,'$."+k+"') IS NOT 'null'","");
 sign=exact(sign,`${nt(2)} IS NOT NEW.observed_tick+1 OR ${nt(3)} IS NOT 0`,`${nt(2)} IS NOT NEW.observed_tick OR ${nt(3)} IS NOT NEW.operation_order`);
 const from=sign.indexOf(' OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=');
 const to=sign.indexOf(' OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=',from);
 if(from<0||to<=from)throw Error('transfer predecessor scope');
 sign=sign.slice(0,from)+sign.slice(to);
 const writer=`CREATE TRIGGER review_mixed_transfer_writer AFTER INSERT ON player_contract_clock_operations WHEN ${transfer} BEGIN
 UPDATE player_signed_contracts SET clock_end_tick=NEW.observed_tick,clock_end_order=NEW.operation_order,clock_end_event_order=NEW.operation_order,clock_end_kind='transfer' WHERE id=${p('oldContractId')} AND world_generation=NEW.generation AND player_id=${p('playerId')};
 INSERT INTO player_signed_contracts(${columns.join(',')},world_generation,signed_at_ms,signing_key,clock_signed_order)
 VALUES(${columns.map((_,i)=>nt(i)).join(',')},NEW.generation,NEW.recorded_at_ms,${p('signingKey')},NEW.operation_order);
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 END`;
 return [...common,close,sign,writer];
}

// Disposable increment: one original current term and one future
// precontract with another club at the exact natural expiry coordinate.
// General predecessor history, dissolution and business consent remain HOLD.
export function boundedMixedPrecontractReview(){
 const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('precontract review SQL anchor '+a);return s.replace(a,b)};
 const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
 const oldHistory="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const history="o.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer','precontract_sign') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const signKind="o.kind='free_agent_sign' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const signKinds="o.kind IN ('free_agent_sign','precontract_sign') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
 const nt=(i:number)=>p('newTerm['+i+']');
 const admissionNames=['review_v3_receipt_admission','review_mixed_v2_admission','review_mixed_free_agent_admission','review_mixed_release_admission','review_mixed_transfer_close_admission','review_mixed_transfer_sign_admission'];
 const common=boundedMixedClubTransferReview().map(s=>{
  if(admissionNames.some(n=>s.startsWith('CREATE TRIGGER '+n+' ')))s=exact(s,oldHistory,history);
  if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,"NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer')","NEW.kind IN ('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer','precontract_sign')");
  if(s.startsWith('CREATE TRIGGER review_v3_signature_insert '))return exact(s,"o.kind IN ('free_agent_sign','transfer') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'","o.kind IN ('free_agent_sign','transfer','precontract_sign') AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'");
  if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_')){
   if(s.split(signKind).length!==3)throw Error('precontract pair source');
   return s.split(signKind).join(signKinds);
  }
  return s;
 });
 const find=(name:string)=>{const a=common.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('precontract missing source '+name);return a[0]};
 let sign=find('review_mixed_free_agent_admission');
 sign=exact(sign,'review_mixed_free_agent_admission','review_mixed_precontract_admission');
 sign=exact(sign,v2+" AND NEW.kind='free_agent_sign' BEGIN",v2+" AND NEW.kind='precontract_sign' BEGIN");
 sign=exact(sign,`${nt(2)} IS NOT NEW.observed_tick+1 OR ${nt(3)} IS NOT 0`,`${nt(2)} IS NOT ((NEW.observed_tick/56)+1)*56 OR ${nt(3)} IS NOT 0`);
 sign=exact(sign,'AND w.day BETWEEN 1 AND 55','AND w.day BETWEEN 32 AND 55');
 const from=sign.indexOf(' OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=');
 const to=sign.indexOf(' OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=',from);
 if(from<0||to<=from)throw Error('precontract predecessor scope');
 sign=sign.slice(0,from)+` OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})<>1
 OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.club_key IS NOT ${nt(1)}
 AND c.clock_signed_order=0 AND c.clock_start_order=0 AND c.start_tick<=NEW.observed_tick AND c.scheduled_end_tick=${nt(2)}
 AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_kind IS NULL
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND (e.contract_id=c.id OR e.successor_contract_id=c.id))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=c.world_generation AND x.contract_id=c.id))
`+sign.slice(to);
 let writer=find('review_mixed_free_agent_writer');
 writer=exact(writer,'review_mixed_free_agent_writer','review_mixed_precontract_writer');
 writer=exact(writer,v2+" AND NEW.kind='free_agent_sign' BEGIN",v2+" AND NEW.kind='precontract_sign' BEGIN");
 return [...common,sign,writer];
}


 // Disposable increment: dissolve only an unstarted ordered V2 precontract
 // against its exact completed signature, leaving its original current term.
 // No future-renewal dissolution, later history or commercial cutover.
 export function boundedMixedPrecontractDissolutionReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('dissolution SQL anchor '+a);return s.replace(a,b)};
  const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
  const oldKinds="('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer','precontract_sign')";
  const kinds="('mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer','precontract_sign','precontract_dissolve')";
  const isDissolve="o.kind='precontract_dissolve' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
  const cols=['player_id','club_key','start_tick','clock_start_order','duration_seasons','scheduled_end_tick','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id','ai_demand_cc'];
  const sr=(key:string)=>"json_extract(s.result_json,'$."+key+"')";
  const source=(c:string,tick:string,order:string)=>`${c}.clock_signed_order>0 AND ${c}.clock_signed_order<${order} AND ${c}.clock_start_order=0 AND ${c}.start_tick>${tick}
   AND ${c}.closed_tick IS NULL AND ${c}.close_reason IS NULL
   AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=${c}.world_generation AND (e.contract_id=${c}.id OR e.successor_contract_id=${c}.id))
   AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=${c}.world_generation AND x.contract_id=${c}.id)
   AND EXISTS(SELECT 1 FROM player_contract_clock_operations s JOIN pc_clock_fact_completions f USING(generation,operation_order)
    JOIN pc_clock_fact_obligations b USING(generation,operation_order)
    WHERE s.generation=${c}.world_generation AND s.operation_order=${c}.clock_signed_order AND s.kind='precontract_sign' AND json_extract(s.result_json,'$.schema') IS 'contract-facts-v2'
    AND s.observed_tick<=${tick} AND ${c}.signing_key=${sr('signingKey')} AND ${c}.signed_at_ms=s.recorded_at_ms AND ${c}.player_id=${sr('playerId')}
    AND ${cols.map((col,i)=>c+'.'+col+' IS '+sr('newTerm['+i+']')).join(' AND ')})
   AND EXISTS(SELECT 1 FROM player_signed_contracts a WHERE a.world_generation=${c}.world_generation AND a.player_id=${c}.player_id AND a.id<>${c}.id
    AND a.club_key<>${c}.club_key AND a.clock_signed_order=0 AND a.clock_start_order=0 AND a.start_tick<=${tick} AND a.scheduled_end_tick=${c}.start_tick
    AND a.closed_tick IS NULL AND a.close_reason IS NULL AND a.clock_end_kind IS NULL
    AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=a.world_generation AND (e.contract_id=a.id OR e.successor_contract_id=a.id))
    AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=a.world_generation AND x.contract_id=a.id))
   AND (SELECT COUNT(*) FROM player_signed_contracts a WHERE a.player_id=${c}.player_id)=2`;
  const pair=`EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isDissolve})`;
  const pairInvalid=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_end_event_order=NEW.operation_order)<>1
   OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_end_event_order
    WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isDissolve} AND c.id=${read('oldContractId')} AND c.player_id=${read('playerId')}
    AND c.clock_end_kind='future_dissolution' AND c.clock_end_tick=o.observed_tick AND c.clock_end_order=o.operation_order AND ${source('c','o.observed_tick','o.operation_order')})
   OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_signed_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=NEW.generation AND x.event_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND (m.clock_start_order=NEW.operation_order OR m.clock_end_event_order=NEW.operation_order))`;
  const common=boundedMixedPrecontractReview().map(s=>{
   if(s.startsWith('CREATE TRIGGER ')&&s.includes('o.kind IN '+oldKinds))s=exact(s,'o.kind IN '+oldKinds,'o.kind IN '+kinds);
   if(s.startsWith('CREATE TRIGGER review_mixed_dispatch '))return exact(s,'NEW.kind IN '+oldKinds,'NEW.kind IN '+kinds);
   if(s.startsWith('CREATE TRIGGER review_v3_signature_update ')){
    // Retain every original immutable-field check and all original-release/transfer rules.
    const from=s.indexOf(' OR OLD.clock_signed_order<>0'),to=s.lastIndexOf(';');
    if(from<0||to<=from)throw Error('dissolution update source');
    const original=s.slice(from+4,to);
    return s.slice(0,from)+` OR ((${original}) AND NOT (
     OLD.clock_end_kind IS NULL AND OLD.clock_end_tick IS NULL AND OLD.clock_end_order IS NULL AND OLD.clock_end_event_order IS NULL
     AND EXISTS(SELECT 1 FROM player_contract_clock_operations d WHERE d.generation=OLD.world_generation AND d.operation_order=NEW.clock_end_event_order
      AND d.kind='precontract_dissolve' AND json_extract(d.result_json,'$.schema') IS 'contract-facts-v2'
      AND json_extract(d.result_json,'$.oldContractId')=OLD.id AND json_extract(d.result_json,'$.playerId')=OLD.player_id
      AND NEW.clock_end_tick=d.observed_tick AND NEW.clock_end_order=d.operation_order AND NEW.clock_end_kind='future_dissolution'
      AND ${source('OLD','d.observed_tick','d.operation_order')}
      AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions f WHERE f.generation=d.generation AND f.operation_order=d.operation_order))))`+s.slice(to);
   }
   if(s.startsWith('CREATE TRIGGER review_v3_pc_clock_fact_')){
    const marker='OR (CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o';
    return exact(s,marker,'OR (CASE WHEN '+pair+' THEN ('+pairInvalid+') WHEN EXISTS(SELECT 1 FROM player_contract_clock_operations o');
   }
   return s;
  });
  const a=common.filter(s=>s.startsWith('CREATE TRIGGER review_mixed_release_admission '));
  if(a.length!==1)throw Error('dissolution admission source');
  let admission=exact(a[0],'review_mixed_release_admission','review_mixed_dissolution_admission');
  admission=exact(admission,v2+" AND NEW.kind='mutual_release' BEGIN",v2+" AND NEW.kind='precontract_dissolve' BEGIN");
  admission=exact(admission,`${p('termClosure.kind')} IS NOT 'release'`,`${p('termClosure.kind')} IS NOT 'future_dissolution'`);
  const from=admission.indexOf(' OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=');
  const to=admission.indexOf(' OR EXISTS(SELECT 1 FROM player_agent_mandates m LEFT JOIN',from);
  if(from<0||to<=from)throw Error('dissolution predecessor scope');
  admission=admission.slice(0,from)+` OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN generated_players g ON g.id=c.player_id AND g.world_generation=c.world_generation
   WHERE c.id=${p('oldContractId')} AND c.player_id=${p('playerId')} AND c.world_generation=NEW.generation AND json_extract(g.payload_json,'$.career_status')='active'
   AND c.clock_end_kind IS NULL AND c.clock_end_tick IS NULL AND c.clock_end_order IS NULL AND c.clock_end_event_order IS NULL
   AND ${source('c','NEW.observed_tick','NEW.operation_order')})
  `+admission.slice(to);
  return [...common,admission,`CREATE TRIGGER review_mixed_dissolution_writer AFTER INSERT ON player_contract_clock_operations WHEN ${v2} AND NEW.kind='precontract_dissolve' BEGIN
   UPDATE player_signed_contracts SET clock_end_tick=NEW.observed_tick,clock_end_order=NEW.operation_order,clock_end_event_order=NEW.operation_order,clock_end_kind='future_dissolution'
    WHERE id=${p('oldContractId')} AND world_generation=NEW.generation AND player_id=${p('playerId')};
   INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
   INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
  END`];
 }

 // Disposable extension: primary release of an already effective V3 renewal
 // successor. Retain all original release, transfer and dissolution predicates.
 // Pending renewal release, override, arbitrary later history remain HOLD.
 export function boundedMixedEffectiveRenewalReleaseReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('effective renewal release anchor '+a);return s.replace(a,b)};
  // Evaluate the source as independent shallow predicates. Do not embed a
  // compound correlated view inside the UPDATE trigger reached by INSERT.
  const sourceChecks=(c:string,tick:string,order:string)=>{
   const origin=`FROM player_contract_clock_operations v JOIN pc_contract_term_events e USING(generation,operation_order)
    JOIN pc_clock_fact_completions f USING(generation,operation_order) JOIN pc_clock_fact_obligations b USING(generation,operation_order)
    JOIN player_signed_contracts a ON a.id=e.contract_id AND a.world_generation=e.generation
    WHERE v.generation=${c}.world_generation AND v.operation_order=${c}.clock_signed_order`;
   return [
    `${c}.clock_signed_order>0 AND ${c}.clock_signed_order<${order} AND ${c}.clock_start_order=0
     AND ${c}.start_tick<=${tick} AND ${c}.scheduled_end_tick>${tick} AND ${c}.closed_tick IS NULL AND ${c}.close_reason IS NULL`,
    `EXISTS(SELECT 1 ${origin} AND v.kind='renewal' AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3'
     AND e.kind='renewal' AND e.successor_contract_id=${c}.id AND e.effective_tick=${c}.start_tick AND e.effective_order=0
     AND a.player_id=${c}.player_id AND a.club_key=${c}.club_key AND a.clock_signed_order=0 AND a.closed_tick IS NULL AND a.clock_end_kind IS NULL)`,
    `EXISTS(SELECT 1 ${origin} AND json_extract(v.result_json,'$.successorContractId')=${c}.id AND json_extract(v.result_json,'$.request.oldContractId')=a.id
     AND json_extract(v.result_json,'$.request.playerId')=${c}.player_id AND json_extract(v.result_json,'$.request.clubKey')=${c}.club_key)`,
    `EXISTS(SELECT 1 ${origin} AND ${c}.signed_at_ms=v.recorded_at_ms AND ${c}.start_tick=v.observed_tick+1
     AND ${c}.signing_key='pc-clock:'||v.generation||':'||v.operation_order||':term'
     AND ${c}.ai_demand_cc IS NULL AND ${c}.scheduled_end_tick=((${c}.start_tick/56)+${c}.duration_seasons)*56)`,
    ...['duration_seasons','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id'].map((col,i)=>`EXISTS(SELECT 1 ${origin} AND ${c}.${col} IS json_extract(v.result_json,'$.request.terms.${['durationSeasons','annualSalaryCc','minimumCc','referenceCc','maximumCc','policyVersion','signedMandateId'][i]}'))`),
    `NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=${c}.world_generation AND z.kind='renewal_cancel' AND z.retracts_renewal_order=${c}.clock_signed_order)`,
    `EXISTS(SELECT 1 ${origin} AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=e.generation AND z.contract_id=a.id AND z.kind='renewal' AND z.operation_order<>e.operation_order
     AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events x WHERE x.generation=z.generation AND x.kind='renewal_cancel' AND x.retracts_renewal_order=z.operation_order)))`,
    `NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=${c}.world_generation AND z.contract_id=${c}.id)`,
    `NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=${c}.world_generation AND x.contract_id=${c}.id)`,
    `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE x.world_generation=${c}.world_generation AND x.player_id=${c}.player_id AND x.id<>${c}.id
     AND x.clock_signed_order<>0 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=x.world_generation AND z.successor_contract_id=x.id AND z.kind='renewal_cancel'))`,
    `(SELECT COUNT(*) FROM player_signed_contracts a WHERE a.world_generation=${c}.world_generation AND a.player_id=${c}.player_id AND a.clock_signed_order=0)=1`,
    `EXISTS(SELECT 1 FROM player_agent_mandates m JOIN player_accounts a ON a.id=m.account_id WHERE m.world_generation=${c}.world_generation AND m.player_id=${c}.player_id
     AND m.id=${c}.signed_mandate_id AND m.end_tick IS NULL AND m.clock_end_kind IS NULL AND m.start_tick<=${tick} AND a.status='active' AND a.email_verified_at IS NOT NULL)`
   ];
  };
  // Diagnostic view only; no trigger references this combined expression.
  const tick='((w.season_number-1)*56+w.day-1)';
  const view=`CREATE VIEW review_effective_renewal_release_sources AS
   SELECT DISTINCT c.id,c.world_generation,c.player_id,c.clock_signed_order,${tick} AS tick
   FROM player_signed_contracts c JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
   WHERE ${sourceChecks('c',tick,'(SELECT COALESCE(MAX(operation_order),0)+1 FROM player_contract_clock_operations WHERE generation=c.world_generation)').map(x=>'('+x+')').join(' AND ')}`;
  // Terminal, release-only review phase. Install atomically only AFTER the
  // full certified mixed fixture has written its history. Do not compose
  // another writer into the near-limit trigger graph. Existing facts remain
  // immutable and every other new operation or fact kind is rejected.
  const mixed=boundedMixedPrecontractDissolutionReview();
  const names=mixed.flatMap(s=>{
   const m=/^CREATE TRIGGER (\w+) (BEFORE|AFTER) (INSERT|UPDATE) ON (\w+)/.exec(s);
   return m&&['player_contract_clock_operations','player_signed_contracts','pc_contract_term_events','pc_clock_fact_obligations','pc_clock_fact_completions','player_agent_mandates'].includes(m[4])?[m[1]]:[];
  });
  const find=(name:string)=>{const a=mixed.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1||!names.includes(name))throw Error('terminal release source '+name);return a[0]};
  const release=find('review_mixed_release_admission');
  const from=release.indexOf(' OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=');
  const to=release.indexOf(' OR EXISTS(SELECT 1 FROM player_agent_mandates m LEFT JOIN',from);
  if(from<0||to<=from)throw Error('terminal release admission scope');
  const admission=exact(release.slice(0,from)+release.slice(to),'\n END',`\n SELECT RAISE(ABORT,'terminal effective renewal release predecessor') WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN generated_players g ON g.id=c.player_id AND g.world_generation=c.world_generation
   WHERE c.id=${p('oldContractId')} AND c.player_id=${p('playerId')} AND c.world_generation=NEW.generation AND json_extract(g.payload_json,'$.career_status')='active'
   AND c.clock_end_kind IS NULL AND c.clock_end_tick IS NULL AND c.clock_end_order IS NULL AND c.clock_end_event_order IS NULL);
   ${sourceChecks('c','NEW.observed_tick','NEW.operation_order').map((check,i)=>`SELECT RAISE(ABORT,'terminal source ${i}') WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=${p('oldContractId')} AND c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND (${check}));`).join('\n   ')}
  END`);
  const fields=['id','player_id','world_generation','club_key','signed_at_ms','start_tick','duration_seasons','scheduled_end_tick','annual_salary_cc','minimum_cc','reference_cc','maximum_cc','policy_version','signed_mandate_id','ai_demand_cc','signing_key','closed_tick','close_reason','clock_signed_order','clock_start_order'];
  const isRelease="o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'";
  const pairInvalid=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_end_event_order=NEW.operation_order)<>1
   OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_end_event_order
    WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND ${isRelease} AND c.id=${read('oldContractId')} AND c.player_id=${read('playerId')}
    AND c.clock_end_kind='release' AND c.clock_end_tick=o.observed_tick AND c.clock_end_order=o.operation_order AND c.closed_tick IS NULL AND c.close_reason IS NULL)
   OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.operation_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.clock_signed_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=NEW.generation AND x.event_order=NEW.operation_order)
   OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.world_generation=NEW.generation AND (m.clock_start_order=NEW.operation_order OR m.clock_end_event_order=NEW.operation_order))`;
  return [
   ...names.map(n=>'DROP TRIGGER '+n),view,
   "CREATE TRIGGER review_terminal_dispatch BEFORE INSERT ON player_contract_clock_operations BEGIN SELECT RAISE(ABORT,'terminal release only') WHERE NEW.kind IS NOT 'mutual_release' OR json_extract(NEW.result_json,'$.schema') IS NOT 'contract-facts-v2'; END",
   admission,find('review_mixed_release_writer'),
   `CREATE TRIGGER review_terminal_signature_update BEFORE UPDATE ON player_signed_contracts BEGIN
    SELECT RAISE(ABORT,'terminal immutable signature') WHERE ${fields.map(k=>'NEW.'+k+' IS NOT OLD.'+k).join(' OR ')};
    SELECT RAISE(ABORT,'terminal receipt-bound release') WHERE OLD.clock_end_kind IS NOT NULL OR OLD.clock_end_tick IS NOT NULL OR OLD.clock_end_order IS NOT NULL OR OLD.clock_end_event_order IS NOT NULL
    OR NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=OLD.world_generation AND o.operation_order=NEW.clock_end_event_order AND ${isRelease}
     AND ${read('oldContractId')}=OLD.id AND ${read('playerId')}=OLD.player_id AND NEW.clock_end_tick=o.observed_tick AND NEW.clock_end_order=o.operation_order AND NEW.clock_end_kind='release'
     AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions f WHERE f.generation=o.generation AND f.operation_order=o.operation_order));
    ${sourceChecks('OLD','NEW.clock_end_tick','NEW.clock_end_event_order').map((check,i)=>`SELECT RAISE(ABORT,'terminal update source ${i}') WHERE (${check}) IS NOT TRUE;`).join('\n    ')}
   END`,
   ...['player_signed_contracts','pc_contract_term_events','player_agent_mandates'].map(table=>`CREATE TRIGGER review_terminal_${table}_insert BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'terminal release no new facts'); END`),
   "CREATE TRIGGER review_terminal_mandate_update BEFORE UPDATE ON player_agent_mandates BEGIN SELECT RAISE(ABORT,'terminal immutable mandate'); END",
   ...['pc_clock_fact_obligations','pc_clock_fact_completions'].map(table=>`CREATE TRIGGER review_terminal_${table}_insert BEFORE INSERT ON ${table} BEGIN
    SELECT RAISE(ABORT,'terminal exact release pair') WHERE EXISTS(SELECT 1 FROM ${table} x WHERE x.generation=NEW.generation AND x.operation_order=NEW.operation_order) OR ${pairInvalid};
   END`)
  ];
 }

 // Independent integration increment: keep the certified terminal fixture
 // unchanged. Separate disjoint admission/closure branches with trigger
 // WHEN predicates instead of adding another nested OR to the old graph.
 // Every supported operation still shares the original receipt-pair writer.
 export function boundedMixedIntegratedRenewalReleaseReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('integrated renewal release anchor '+a);return s.replace(a,b)};
  const mixed=boundedMixedPrecontractDissolutionReview(),terminal=boundedMixedEffectiveRenewalReleaseReview();
  const pick=(sql:string[],name:string)=>{const a=sql.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('integrated release source '+name);return a[0]};
  const views=terminal.filter(s=>s.startsWith('CREATE VIEW review_effective_renewal_release_sources '));if(views.length!==1)throw Error('integrated release view');
  const release="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2' AND NEW.kind='mutual_release'";
  // Route any non-baseline signed predecessor to the stricter renewed-source
  // proof, including canceled or wrong-kind terms (which it must reject).
  const admissionScope=`EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=${p('oldContractId')} AND c.clock_signed_order>0)`;
  const updateScope=`OLD.clock_signed_order>0 AND EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=OLD.world_generation AND o.operation_order=NEW.clock_end_event_order AND o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2')`;
  const newAdmission=exact(exact(pick(terminal,'review_mixed_release_admission'),'CREATE TRIGGER review_mixed_release_admission ','CREATE TRIGGER review_integrated_renewed_release_admission '),'WHEN '+release+' BEGIN','WHEN '+release+' AND ('+admissionScope+') BEGIN');
  const newUpdate=exact(exact(pick(terminal,'review_terminal_signature_update'),'CREATE TRIGGER review_terminal_signature_update ','CREATE TRIGGER review_integrated_renewed_release_update '),'BEFORE UPDATE ON player_signed_contracts BEGIN','BEFORE UPDATE ON player_signed_contracts WHEN ('+updateScope+') BEGIN');
  const common=mixed.map(s=>{
   if(s.startsWith('CREATE TRIGGER review_mixed_release_admission '))return exact(s,'WHEN '+release+' BEGIN','WHEN '+release+' AND NOT ('+admissionScope+') BEGIN');
   if(s.startsWith('CREATE TRIGGER review_v3_signature_update '))return exact(s,'BEFORE UPDATE ON player_signed_contracts BEGIN','BEFORE UPDATE ON player_signed_contracts WHEN NOT ('+updateScope+') BEGIN');
   return s;
  });
  return [...common,...views,newAdmission,newUpdate];
 }

 // Bounded mixed transfer from an effective V3 renewal. Reuse the certified
 // shallow source proof and exact existing transfer signing/pair checks.
 // No pending successor, override, changed mandate or finance authority.
 export function boundedMixedIntegratedRenewalTransferReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('integrated renewal transfer anchor '+a);return s.replace(a,b)};
  const mixed=boundedMixedIntegratedRenewalReleaseReview();
  const pick=(name:string)=>{const a=mixed.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('renewed transfer source '+name);return a[0]};
  const v2="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2'";
  const scope=`EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=${p('oldContractId')} AND c.clock_signed_order>0)`;
  const updateScope=`OLD.clock_signed_order>0 AND EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=OLD.world_generation AND o.operation_order=NEW.clock_end_event_order AND o.kind='transfer' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2')`;
  let admission=pick('review_integrated_renewed_release_admission');
  admission=exact(admission,'CREATE TRIGGER review_integrated_renewed_release_admission ','CREATE TRIGGER review_integrated_renewed_transfer_admission ');
  admission=exact(admission,"NEW.kind='mutual_release'","NEW.kind='transfer'");
  for(const k of ['newTerm','signingKey'])admission=exact(admission," OR json_type(NEW.result_json,'$."+k+"') IS NOT 'null'","");
  admission=exact(admission,`${p('termClosure.kind')} IS NOT 'release'`,`${p('termClosure.kind')} IS NOT 'transfer'`);
  admission=exact(admission,'AND w.day BETWEEN 1 AND 55','AND (w.day BETWEEN 1 AND 12 OR w.day BETWEEN 32 AND 34)');
  admission=exact(admission,'AND c.clock_end_kind IS NULL AND c.clock_end_tick IS NULL',`AND c.club_key IS NOT ${p('newTerm[1]')} AND c.clock_end_kind IS NULL AND c.clock_end_tick IS NULL`);
  let update=pick('review_integrated_renewed_release_update');
  update=exact(update,'CREATE TRIGGER review_integrated_renewed_release_update ','CREATE TRIGGER review_integrated_renewed_transfer_update ');
  // The WHEN and receipt-owner conditions each name the operation kind.
  if(update.split("o.kind='mutual_release'").length!==3)throw Error('renewed transfer update kind');
  update=update.replaceAll("o.kind='mutual_release'","o.kind='transfer'");
  update=exact(update,"NEW.clock_end_kind='release'","NEW.clock_end_kind='transfer'");
  const common=mixed.map(s=>{
   if(s.startsWith('CREATE TRIGGER review_mixed_transfer_close_admission '))return exact(s,'WHEN '+v2+" AND NEW.kind='transfer' BEGIN",'WHEN '+v2+" AND NEW.kind='transfer' AND NOT ("+scope+') BEGIN');
   if(s.startsWith('CREATE TRIGGER review_v3_signature_update '))return exact(s,') BEGIN\n SELECT RAISE(ABORT,',') AND NOT ('+updateScope+') BEGIN\n SELECT RAISE(ABORT,');
   return s;
  });
  return [...common,admission,update];
 }

 // Original term release after all its V3 renewals were explicitly retracted.
 // No pending or effective successor, non-V3 history, override or re-signing.
 export function boundedMixedCanceledRenewalReleaseReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('canceled renewal release anchor '+a);return s.replace(a,b)};
  const mixed=boundedMixedIntegratedRenewalTransferReview();
  const pick=mixed.filter(s=>s.startsWith('CREATE TRIGGER review_mixed_release_admission '));
  if(pick.length!==1)throw Error('canceled renewal source');
  const scope=`EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.contract_id=${p('oldContractId')})`;
  const base=pick[0];
  const common=mixed.map(s=>s===base?exact(s,' BEGIN\n SELECT RAISE(ABORT,',' AND NOT ('+scope+') BEGIN\n SELECT RAISE(ABORT,'):s);
  let admission=exact(base,'review_mixed_release_admission','review_canceled_renewal_release_admission');
  admission=exact(admission,' BEGIN\n SELECT RAISE(ABORT,',' AND ('+scope+') BEGIN\n SELECT RAISE(ABORT,');
  admission=exact(admission,` OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})<>1`,'');
  admission=exact(admission,` AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND (e.contract_id=c.id OR e.successor_contract_id=c.id))`,'');
  // Require exact completed V3 renewal/retraction pairs for every signed
  // successor, not merely the existence of a cancellation somewhere.
  const paired=`EXISTS(SELECT 1 FROM pc_contract_term_events e
   JOIN player_contract_clock_operations v USING(generation,operation_order)
   JOIN pc_clock_fact_completions f USING(generation,operation_order)
   JOIN pc_clock_fact_obligations b USING(generation,operation_order)
   JOIN pc_contract_term_events z ON z.generation=e.generation AND z.retracts_renewal_order=e.operation_order
   JOIN player_contract_clock_operations w ON w.generation=z.generation AND w.operation_order=z.operation_order
   JOIN pc_clock_fact_completions g ON g.generation=z.generation AND g.operation_order=z.operation_order
   JOIN pc_clock_fact_obligations k ON k.generation=z.generation AND k.operation_order=z.operation_order
   WHERE e.generation=c.world_generation AND e.contract_id=${p('oldContractId')} AND e.successor_contract_id=c.id
   AND e.kind='renewal' AND e.operation_order=c.clock_signed_order AND e.effective_tick=c.start_tick AND e.effective_order=0
   AND z.kind='renewal_cancel' AND z.contract_id=e.contract_id AND z.successor_contract_id=c.id
   AND z.operation_order>e.operation_order AND z.operation_order<NEW.operation_order AND z.effective_tick=v.observed_tick AND z.effective_order=z.operation_order
   AND w.observed_tick=v.observed_tick AND v.kind='renewal' AND w.kind='renewal_cancel'
   AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(w.result_json,'$.schema') IS 'contract-renewal-facts-v3'
   AND json_extract(v.result_json,'$.request.oldContractId')=e.contract_id AND json_extract(v.result_json,'$.successorContractId')=c.id
   AND json_extract(w.result_json,'$.request.oldContractId')=e.contract_id AND json_extract(w.result_json,'$.successorContractId')=c.id
   AND json_extract(w.result_json,'$.request.renewalOrder')=e.operation_order)`;
  admission=exact(admission,'\n END',`\n SELECT RAISE(ABORT,'canceled renewal release scope') WHERE
   (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.clock_signed_order=0)<>1
   OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.id<>${p('oldContractId')})
   OR EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.successor_contract_id=${p('oldContractId')});
  SELECT RAISE(ABORT,'canceled renewal release successor') WHERE EXISTS(SELECT 1 FROM player_signed_contracts c
   WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.id<>${p('oldContractId')}
   AND (c.clock_signed_order<=0 OR c.clock_start_order<>0 OR c.closed_tick IS NOT NULL OR c.clock_end_kind IS NOT NULL
    OR c.club_key IS NOT (SELECT club_key FROM player_signed_contracts WHERE id=${p('oldContractId')})
    OR NOT (${paired})));
  SELECT RAISE(ABORT,'canceled renewal release unexpected edge') WHERE EXISTS(SELECT 1 FROM pc_contract_term_events e
   WHERE e.generation=NEW.generation AND e.contract_id=${p('oldContractId')} AND (
    e.kind NOT IN ('renewal','renewal_cancel') OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=e.successor_contract_id AND c.world_generation=e.generation AND c.player_id=${p('playerId')} AND c.clock_signed_order>0)
    OR (e.kind='renewal' AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=e.generation AND z.retracts_renewal_order=e.operation_order AND z.kind='renewal_cancel' AND z.operation_order<NEW.operation_order))));
 END`);
  return [...common,admission];
 }

 // Transfer of the original term after every renewal has been retracted.
 // Reuse the certified cancellation lineage predicates and existing V2
 // transfer signer, writer, receipt pairing and immutable update.
 export function boundedMixedCanceledRenewalTransferReview(){
  const exact=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error('canceled renewal transfer anchor '+a);return s.replace(a,b)};
  const mixed=boundedMixedCanceledRenewalReleaseReview();
  const pick=(name:string)=>{const a=mixed.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('canceled transfer source '+name);return a[0]};
  const scope=`EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=NEW.generation AND e.contract_id=${p('oldContractId')})`;
  let admission=pick('review_canceled_renewal_release_admission');
  admission=exact(admission,'CREATE TRIGGER review_canceled_renewal_release_admission ','CREATE TRIGGER review_canceled_renewal_transfer_admission ');
  admission=exact(admission,"NEW.kind='mutual_release'","NEW.kind='transfer'");
  for(const k of ['newTerm','signingKey'])admission=exact(admission," OR json_type(NEW.result_json,'$."+k+"') IS NOT 'null'","");
  admission=exact(admission,`${p('termClosure.kind')} IS NOT 'release'`,`${p('termClosure.kind')} IS NOT 'transfer'`);
  admission=exact(admission,'AND c.start_tick<=NEW.observed_tick',`AND c.club_key IS NOT ${p('newTerm[1]')} AND c.start_tick<=NEW.observed_tick`);
  admission=exact(admission,'AND w.day BETWEEN 1 AND 55','AND (w.day BETWEEN 1 AND 12 OR w.day BETWEEN 32 AND 34)');
  const base=pick('review_mixed_transfer_close_admission');
  return [...mixed.map(s=>s===base?exact(s,' BEGIN\n SELECT RAISE(ABORT,',' AND NOT ('+scope+') BEGIN\n SELECT RAISE(ABORT,'):s),admission];
 }

 // One new free-agent signature after an original term was released
 // following explicit V3 retractions. No other historical term shapes.
 export function boundedMixedCanceledRenewalResignReview(){
  const mixed=boundedMixedCanceledRenewalTransferReview();
  const pick=(name:string)=>{const a=mixed.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('canceled re-sign source '+name);return a[0]};
  const base=pick('review_mixed_free_agent_admission');
  const sign="json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2' AND NEW.kind='free_agent_sign'";
  const scope=`(SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=${p('playerId')})>1`;
  const from=base.indexOf(' OR (SELECT COUNT(*) FROM player_signed_contracts c WHERE c.player_id=');
  const to=base.indexOf(' OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=NEW.generation AND (o.operation_key=',from);
  if(from<0||to<=from)throw Error('canceled re-sign predecessor scope');
  // One common admission, not two copies of the large signing expression.
  // Partition only the historical predecessor guards; they must all abort
  // atomically before the same receipt-owned free-agent writer executes.
  const baseline=base.slice(from,to);
  if(!baseline.startsWith(' OR '))throw Error('ordinary signing predecessor');
  const common=base.slice(0,from)+base.slice(to);
  const ordinary=`CREATE TRIGGER review_resign_ordinary_history BEFORE INSERT ON player_contract_clock_operations WHEN ${sign} AND NOT (${scope}) BEGIN
   SELECT RAISE(ABORT,'ordinary signing history') WHERE ${baseline.slice(4)};
  END`;
  const originalScope=`a.world_generation=NEW.generation AND a.player_id=${p('playerId')} AND a.clock_signed_order=0`;
  const pairFrom=`FROM pc_contract_term_events e
   JOIN player_contract_clock_operations v USING(generation,operation_order)
   JOIN pc_clock_fact_completions f USING(generation,operation_order)
   JOIN pc_clock_fact_obligations b USING(generation,operation_order)
   JOIN pc_contract_term_events z ON z.generation=e.generation AND z.retracts_renewal_order=e.operation_order
   JOIN player_contract_clock_operations w ON w.generation=z.generation AND w.operation_order=z.operation_order
   JOIN pc_clock_fact_completions g ON g.generation=z.generation AND g.operation_order=z.operation_order
   JOIN pc_clock_fact_obligations k ON k.generation=z.generation AND k.operation_order=z.operation_order
   WHERE e.generation=c.world_generation AND e.contract_id=a.id AND e.successor_contract_id=c.id AND e.operation_order=c.clock_signed_order`;
  const pairChecks=[
   "e.kind='renewal' AND e.effective_tick=c.start_tick AND e.effective_order=0 AND z.kind='renewal_cancel' AND z.contract_id=e.contract_id AND z.successor_contract_id=c.id",
   "z.operation_order>e.operation_order AND z.operation_order<a.clock_end_event_order AND z.effective_tick=v.observed_tick AND z.effective_order=z.operation_order AND w.observed_tick=v.observed_tick",
   "v.kind='renewal' AND w.kind='renewal_cancel' AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(w.result_json,'$.schema') IS 'contract-renewal-facts-v3'",
   "json_extract(v.result_json,'$.request.oldContractId')=e.contract_id AND json_extract(v.result_json,'$.successorContractId')=c.id",
   "json_extract(w.result_json,'$.request.oldContractId')=e.contract_id AND json_extract(w.result_json,'$.successorContractId')=c.id AND json_extract(w.result_json,'$.request.renewalOrder')=e.operation_order"
  ];
  const successorFrom=`FROM player_signed_contracts a JOIN player_signed_contracts c ON c.world_generation=a.world_generation AND c.player_id=a.player_id AND c.id<>a.id WHERE ${originalScope}`;
  const historical=`CREATE TRIGGER review_canceled_renewal_resign_admission BEFORE INSERT ON player_contract_clock_operations WHEN ${sign} AND (${scope}) BEGIN
   SELECT RAISE(ABORT,'canceled re-sign unique original') WHERE (SELECT COUNT(*) FROM player_signed_contracts a WHERE ${originalScope})<>1;
   SELECT RAISE(ABORT,'canceled re-sign completed original release') WHERE NOT EXISTS(
    SELECT 1 FROM player_signed_contracts a JOIN player_contract_clock_operations o ON o.generation=a.world_generation AND o.operation_order=a.clock_end_event_order
    JOIN pc_clock_fact_completions f ON f.generation=o.generation AND f.operation_order=o.operation_order
    JOIN pc_clock_fact_obligations b ON b.generation=o.generation AND b.operation_order=o.operation_order
    WHERE ${originalScope} AND a.clock_start_order=0 AND a.closed_tick IS NULL AND a.close_reason IS NULL
    AND a.clock_end_kind='release' AND a.clock_end_tick=o.observed_tick AND a.clock_end_order=o.operation_order
    AND o.operation_order<NEW.operation_order AND o.observed_tick<=NEW.observed_tick
    AND o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'
    AND ${read('oldContractId')}=a.id AND ${read('playerId')}=a.player_id);
   SELECT RAISE(ABORT,'canceled re-sign override') WHERE EXISTS(SELECT 1 FROM player_signed_contracts a JOIN player_contract_clock_renewal_overrides x ON x.generation=a.world_generation AND x.contract_id=a.id WHERE ${originalScope});
   SELECT RAISE(ABORT,'canceled re-sign scope') WHERE NOT EXISTS(SELECT 1 ${successorFrom})
    OR EXISTS(SELECT 1 FROM player_signed_contracts a JOIN pc_contract_term_events e ON e.generation=a.world_generation AND e.successor_contract_id=a.id WHERE ${originalScope});
   SELECT RAISE(ABORT,'canceled re-sign successor shape') WHERE EXISTS(SELECT 1 ${successorFrom}
    AND (c.clock_signed_order<=0 OR c.clock_start_order<>0 OR c.closed_tick IS NOT NULL OR c.clock_end_kind IS NOT NULL OR c.club_key IS NOT a.club_key));
   SELECT RAISE(ABORT,'canceled re-sign unique retraction') WHERE EXISTS(SELECT 1 ${successorFrom} AND (SELECT COUNT(*) ${pairFrom})<>1);
   ${pairChecks.map((check,i)=>`SELECT RAISE(ABORT,'canceled re-sign retraction ${i}') WHERE EXISTS(SELECT 1 ${successorFrom} AND NOT EXISTS(SELECT 1 ${pairFrom} AND (${check}))); `).join('\n   ')}
   SELECT RAISE(ABORT,'canceled re-sign unexpected edge') WHERE EXISTS(SELECT 1 FROM player_signed_contracts a JOIN pc_contract_term_events e ON e.generation=a.world_generation AND e.contract_id=a.id WHERE ${originalScope}
    AND (e.kind NOT IN ('renewal','renewal_cancel') OR NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=e.successor_contract_id AND c.world_generation=e.generation AND c.player_id=a.player_id AND c.clock_signed_order>0)));
   SELECT RAISE(ABORT,'canceled re-sign outstanding renewal') WHERE EXISTS(SELECT 1 FROM player_signed_contracts a JOIN pc_contract_term_events e ON e.generation=a.world_generation AND e.contract_id=a.id WHERE ${originalScope}
    AND e.kind='renewal' AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=e.generation AND z.retracts_renewal_order=e.operation_order AND z.kind='renewal_cancel' AND z.operation_order<a.clock_end_event_order));
  END`;
  return [...mixed.map(s=>s===base?common:s),ordinary,historical];
 }

 // Bounded re-sign after the release of an effective V3 successor.
 // A completed release certifies the immutable source proof at its own
 // coordinate; this guard additionally rejects any intervening live term.
 export function boundedMixedEffectiveRenewalResignReview(){
  const mixed=boundedMixedCanceledRenewalResignReview();
  const pick=(name:string)=>{const a=mixed.filter(s=>s.startsWith('CREATE TRIGGER '+name+' '));if(a.length!==1)throw Error('effective re-sign source '+name);return a[0]};
  const historical=pick('review_canceled_renewal_resign_admission');
  const scope=`EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.clock_signed_order>0 AND c.clock_end_kind='release')`;
  const header=historical.indexOf(' BEGIN\n');if(header<0)throw Error('effective re-sign header');
  const original=`a.world_generation=NEW.generation AND a.player_id=${p('playerId')} AND a.clock_signed_order=0`;
  const released=`r.world_generation=NEW.generation AND r.player_id=${p('playerId')} AND r.clock_signed_order>0 AND r.clock_end_kind='release'`;
  const lineage=`FROM player_signed_contracts a JOIN player_signed_contracts r ON r.world_generation=a.world_generation AND r.player_id=a.player_id
   JOIN pc_contract_term_events e ON e.generation=a.world_generation AND e.contract_id=a.id AND e.successor_contract_id=r.id AND e.operation_order=r.clock_signed_order
   JOIN player_contract_clock_operations v ON v.generation=e.generation AND v.operation_order=e.operation_order
   JOIN pc_clock_fact_completions f ON f.generation=v.generation AND f.operation_order=v.operation_order
   JOIN pc_clock_fact_obligations b ON b.generation=v.generation AND b.operation_order=v.operation_order
   WHERE ${original} AND ${released}`;
  const lineageChecks=[
   "a.clock_start_order=0 AND a.closed_tick IS NULL AND a.close_reason IS NULL AND a.clock_end_kind IS NULL AND a.club_key=r.club_key",
   "e.kind='renewal' AND e.effective_tick=r.start_tick AND e.effective_order=0 AND r.clock_start_order=0 AND r.start_tick<=r.clock_end_tick AND r.clock_end_tick<r.scheduled_end_tick",
   "v.kind='renewal' AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(v.result_json,'$.request.oldContractId')=a.id AND json_extract(v.result_json,'$.successorContractId')=r.id",
   "NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=e.generation AND z.kind='renewal_cancel' AND z.retracts_renewal_order=e.operation_order)",
   "NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=e.generation AND z.contract_id=r.id)"
  ];
  const other=`FROM player_signed_contracts a JOIN player_signed_contracts r ON r.world_generation=a.world_generation AND r.player_id=a.player_id
   JOIN player_signed_contracts c ON c.world_generation=a.world_generation AND c.player_id=a.player_id AND c.id<>a.id AND c.id<>r.id WHERE ${original} AND ${released}`;
  const canceled=`FROM pc_contract_term_events e JOIN pc_contract_term_events z ON z.generation=e.generation AND z.retracts_renewal_order=e.operation_order
   JOIN player_contract_clock_operations v ON v.generation=e.generation AND v.operation_order=e.operation_order
   JOIN player_contract_clock_operations w ON w.generation=z.generation AND w.operation_order=z.operation_order
   JOIN pc_clock_fact_completions f ON f.generation=v.generation AND f.operation_order=v.operation_order
   JOIN pc_clock_fact_completions g ON g.generation=w.generation AND g.operation_order=w.operation_order
   JOIN pc_clock_fact_obligations b ON b.generation=v.generation AND b.operation_order=v.operation_order
   JOIN pc_clock_fact_obligations k ON k.generation=w.generation AND k.operation_order=w.operation_order
   WHERE e.generation=a.world_generation AND e.contract_id=a.id AND e.successor_contract_id=c.id AND e.operation_order=c.clock_signed_order`;
  const cancelChecks=[
   "e.kind='renewal' AND e.effective_tick=c.start_tick AND e.effective_order=0 AND z.kind='renewal_cancel' AND z.contract_id=a.id AND z.successor_contract_id=c.id",
   "z.operation_order>e.operation_order AND z.operation_order<r.clock_end_event_order AND z.effective_tick=v.observed_tick AND z.effective_order=z.operation_order AND w.observed_tick=v.observed_tick",
   "v.kind='renewal' AND w.kind='renewal_cancel' AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(w.result_json,'$.schema') IS 'contract-renewal-facts-v3'",
   "json_extract(v.result_json,'$.request.oldContractId')=a.id AND json_extract(v.result_json,'$.successorContractId')=c.id",
   "json_extract(w.result_json,'$.request.oldContractId')=a.id AND json_extract(w.result_json,'$.successorContractId')=c.id AND json_extract(w.result_json,'$.request.renewalOrder')=e.operation_order"
  ];
  const admission=`CREATE TRIGGER review_effective_renewal_resign_admission BEFORE INSERT ON player_contract_clock_operations WHEN json_extract(NEW.result_json,'$.schema') IS 'contract-facts-v2' AND NEW.kind='free_agent_sign' AND (${scope}) BEGIN
   SELECT RAISE(ABORT,'effective re-sign unique baseline') WHERE (SELECT COUNT(*) FROM player_signed_contracts a WHERE ${original})<>1;
   SELECT RAISE(ABORT,'effective re-sign unique release') WHERE (SELECT COUNT(*) FROM player_signed_contracts r WHERE ${released})<>1;
   SELECT RAISE(ABORT,'effective re-sign completed release') WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts r
    JOIN player_contract_clock_operations o ON o.generation=r.world_generation AND o.operation_order=r.clock_end_event_order
    JOIN pc_clock_fact_completions f ON f.generation=o.generation AND f.operation_order=o.operation_order
    JOIN pc_clock_fact_obligations b ON b.generation=o.generation AND b.operation_order=o.operation_order
    WHERE ${released} AND r.closed_tick IS NULL AND r.close_reason IS NULL AND r.clock_end_tick=o.observed_tick AND r.clock_end_order=o.operation_order
    AND o.operation_order<NEW.operation_order AND o.observed_tick<=NEW.observed_tick AND o.kind='mutual_release' AND json_extract(o.result_json,'$.schema') IS 'contract-facts-v2'
    AND ${read('oldContractId')}=r.id AND ${read('playerId')}=r.player_id);
   SELECT RAISE(ABORT,'effective re-sign unique lineage') WHERE (SELECT COUNT(*) ${lineage})<>1;
   ${lineageChecks.map((check,i)=>`SELECT RAISE(ABORT,'effective re-sign lineage ${i}') WHERE NOT EXISTS(SELECT 1 ${lineage} AND (${check}));`).join('\n   ')}
   SELECT RAISE(ABORT,'effective re-sign override') WHERE EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_clock_renewal_overrides x ON x.generation=c.world_generation AND x.contract_id=c.id WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')});
   SELECT RAISE(ABORT,'effective re-sign other term shape') WHERE EXISTS(SELECT 1 ${other} AND (c.clock_signed_order<=0 OR c.clock_start_order<>0 OR c.closed_tick IS NOT NULL OR c.clock_end_kind IS NOT NULL OR c.club_key IS NOT a.club_key));
   SELECT RAISE(ABORT,'effective re-sign unique retraction') WHERE EXISTS(SELECT 1 ${other} AND (SELECT COUNT(*) ${canceled})<>1);
   ${cancelChecks.map((check,i)=>`SELECT RAISE(ABORT,'effective re-sign retraction ${i}') WHERE EXISTS(SELECT 1 ${other} AND NOT EXISTS(SELECT 1 ${canceled} AND (${check}))); `).join('\n   ')}
   SELECT RAISE(ABORT,'effective re-sign unexpected edge') WHERE EXISTS(SELECT 1 FROM player_signed_contracts c JOIN pc_contract_term_events e ON e.generation=c.world_generation AND e.contract_id=c.id WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND (c.clock_signed_order<>0 OR e.kind NOT IN ('renewal','renewal_cancel') OR NOT EXISTS(SELECT 1 FROM player_signed_contracts s WHERE s.id=e.successor_contract_id AND s.world_generation=c.world_generation AND s.player_id=c.player_id AND s.clock_signed_order>0)));
  END`;
  return [...mixed.map(s=>s===historical?s.slice(0,header)+' AND NOT ('+scope+')'+s.slice(header):s),admission];
 }

// Disposable deep episode variant. Existing shallow review graph is unchanged.
// Immutable V3 receipt-owned writes and term-event identity guards remain
// installed. Use independent shallow predicates to avoid recursive trigger
// expression growth. All non-root signatures need completed V3 origins.
export function boundedMixedDeepGenealogyReview(){
 const mixed=boundedMixedEffectiveRenewalResignReview();
 const checks=(c:string,tick:string,order:string,closed:boolean)=>{
  const scope=(x:string)=>`${x}.world_generation=${c}.world_generation AND ${x}.player_id=${c}.player_id`;
  const unretracted=(e:string)=>`NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=${e}.generation AND z.kind='renewal_cancel' AND z.retracts_renewal_order=${e}.operation_order)`;
  const outgoing=(x:string)=>`FROM pc_contract_term_events e WHERE e.generation=${x}.world_generation AND e.contract_id=${x}.id AND e.kind='renewal' AND ${unretracted('e')}`;
  const canceled=(x:string)=>`EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=${x}.world_generation AND z.kind='renewal_cancel' AND z.successor_contract_id=${x}.id)`;
  return [
   `${c}.clock_signed_order>0 AND ${c}.clock_signed_order<${order} AND ${c}.clock_start_order=0 AND ${c}.start_tick<=${tick} AND ${tick}<${c}.scheduled_end_tick AND ${c}.closed_tick IS NULL AND ${c}.close_reason IS NULL`,
   `(SELECT COUNT(*) FROM player_signed_contracts x WHERE ${scope('x')}) BETWEEN 2 AND 8`,
   `(SELECT COUNT(*) FROM player_signed_contracts x WHERE ${scope('x')} AND x.clock_signed_order=0)=1`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE ${scope('x')} AND (x.club_key IS NOT ${c}.club_key OR x.clock_start_order<>0 OR x.closed_tick IS NOT NULL OR x.close_reason IS NOT NULL OR x.clock_signed_order>=${order} OR (x.id<>${c}.id AND (x.clock_end_kind IS NOT NULL OR x.clock_end_tick IS NOT NULL OR x.clock_end_order IS NOT NULL OR x.clock_end_event_order IS NOT NULL))))`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x JOIN player_contract_clock_renewal_overrides o ON o.contract_id=x.id WHERE ${scope('x')})`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE ${scope('x')} AND x.clock_signed_order>0 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e JOIN player_contract_clock_operations v USING(generation,operation_order) JOIN pc_clock_fact_completions f USING(generation,operation_order) JOIN pc_clock_fact_obligations b USING(generation,operation_order) JOIN player_signed_contracts a ON a.id=e.contract_id WHERE e.generation=x.world_generation AND e.operation_order=x.clock_signed_order AND e.kind='renewal' AND e.successor_contract_id=x.id AND e.effective_tick=x.start_tick AND e.effective_order=0 AND a.world_generation=x.world_generation AND a.player_id=x.player_id AND a.club_key=x.club_key AND a.clock_signed_order<x.clock_signed_order AND v.kind='renewal' AND json_extract(v.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(v.result_json,'$.request.oldContractId')=a.id AND json_extract(v.result_json,'$.successorContractId')=x.id))`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x JOIN pc_contract_term_events e ON e.generation=x.world_generation AND e.contract_id=x.id WHERE ${scope('x')} AND (e.kind NOT IN ('renewal','renewal_cancel') OR e.operation_order>=${order} OR NOT EXISTS(SELECT 1 FROM player_signed_contracts y WHERE y.id=e.successor_contract_id AND y.world_generation=x.world_generation AND y.player_id=x.player_id)))`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x JOIN pc_contract_term_events z ON z.generation=x.world_generation AND z.successor_contract_id=x.id AND z.kind='renewal_cancel' WHERE ${scope('x')} AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e JOIN player_contract_clock_operations v ON v.generation=e.generation AND v.operation_order=e.operation_order JOIN player_contract_clock_operations w ON w.generation=z.generation AND w.operation_order=z.operation_order JOIN pc_clock_fact_completions f ON f.generation=w.generation AND f.operation_order=w.operation_order JOIN pc_clock_fact_obligations b ON b.generation=w.generation AND b.operation_order=w.operation_order WHERE e.generation=z.generation AND e.operation_order=z.retracts_renewal_order AND e.kind='renewal' AND e.contract_id=z.contract_id AND e.successor_contract_id=x.id AND e.operation_order=x.clock_signed_order AND z.operation_order>e.operation_order AND z.effective_tick=v.observed_tick AND z.effective_order=z.operation_order AND w.observed_tick=v.observed_tick AND w.kind='renewal_cancel' AND json_extract(w.result_json,'$.schema') IS 'contract-renewal-facts-v3' AND json_extract(w.result_json,'$.request.renewalOrder')=e.operation_order AND json_extract(w.result_json,'$.successorContractId')=x.id))`,
   `NOT (${canceled(c)}) AND NOT EXISTS(SELECT 1 ${outgoing(c)})`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE ${scope('x')} AND x.id<>${c}.id AND NOT (${canceled('x')}) AND (SELECT COUNT(*) ${outgoing('x')})<>1)`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE ${scope('x')} AND ${canceled('x')} AND EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=x.world_generation AND e.contract_id=x.id))`,
   `NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE ${scope('x')} AND x.clock_signed_order>0 AND NOT EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.id=x.signed_mandate_id AND m.world_generation=x.world_generation AND m.player_id=x.player_id AND (m.start_tick,m.clock_start_order)<(x.start_tick-1,x.clock_signed_order) AND (m.clock_end_event_order IS NULL OR (m.clock_end_tick,m.clock_end_order)>=(x.start_tick-1,x.clock_signed_order))))`,
   `EXISTS(SELECT 1 FROM player_agent_mandates m JOIN player_accounts a ON a.id=m.account_id WHERE m.world_generation=${c}.world_generation AND m.player_id=${c}.player_id AND m.end_tick IS NULL AND m.clock_end_kind IS NULL AND a.status='active' AND a.email_verified_at IS NOT NULL)`,
   ...(closed?[`${c}.clock_end_kind='release' AND ${c}.clock_end_order=${c}.clock_end_event_order AND ${c}.clock_end_event_order<NEW.operation_order AND ${c}.clock_end_tick<=NEW.observed_tick`]:[])
  ];
 };
 const admission=(s:string)=>{const from=s.indexOf("SELECT RAISE(ABORT,'terminal source 0')"),end=s.lastIndexOf('END');if(from<0||end<=from)throw Error('deep admission anchor');return s.slice(0,from)+checks('c','NEW.observed_tick','NEW.operation_order',false).map((check,i)=>`SELECT RAISE(ABORT,'deep source ${i}') WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=${p('oldContractId')} AND c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND (${check}));`).join('\n   ')+'\n END';};
 const update=(s:string)=>{const from=s.indexOf("SELECT RAISE(ABORT,'terminal update source 0')"),end=s.lastIndexOf('END');if(from<0||end<=from)throw Error('deep update anchor');return s.slice(0,from)+checks('OLD','NEW.clock_end_tick','NEW.clock_end_event_order',false).map((check,i)=>`SELECT RAISE(ABORT,'deep update source ${i}') WHERE (${check}) IS NOT TRUE;`).join('\n   ')+'\n END';};
 const resign=(s:string)=>{const from=s.indexOf("SELECT RAISE(ABORT,'effective re-sign unique lineage')");if(from<0)throw Error('deep resign anchor');return s.slice(0,from)+checks('c','c.clock_end_tick','c.clock_end_event_order',true).map((check,i)=>`SELECT RAISE(ABORT,'deep re-sign source ${i}') WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=NEW.generation AND c.player_id=${p('playerId')} AND c.clock_signed_order>0 AND c.clock_end_kind='release' AND (${check}));`).join('\n   ')+'\n END';};
 return mixed.map(s=>s.startsWith('CREATE TRIGGER review_integrated_renewed_release_admission ')||s.startsWith('CREATE TRIGGER review_integrated_renewed_transfer_admission ')?admission(s):s.startsWith('CREATE TRIGGER review_integrated_renewed_release_update ')||s.startsWith('CREATE TRIGGER review_integrated_renewed_transfer_update ')?update(s):s.startsWith('CREATE TRIGGER review_effective_renewal_resign_admission ')?resign(s):s);
}
