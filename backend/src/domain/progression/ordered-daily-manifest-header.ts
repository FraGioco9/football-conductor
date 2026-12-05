/** PC-F1 R3 V2 review-only, isolated F4 header plan. No writer/caller is
 * enabled. The source must come from the server-owned canonical F4 source
 * reader; this is not an independently certified epoch/receipt authority.
 * Do not execute until all ordered F4 member and phase guards are installed
 * in an isolated rehearsal. No legacy fallback on this ordered-only path. */
import type {Database,Statement} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {prepareTrainingSnapshotAdmission} from '../../ordered-training-snapshot-admission.ts';
import type {TrainingSnapshotBoundary} from '../../ordered-training-snapshot-scope.ts';
export const DAILY_ACTIVE_POPULATION=`FROM generated_players p JOIN world_state w ON w.id=1
 WHERE p.entry_season<=w.season_number AND json_extract(p.payload_json,'$.career_status')='active'`;
export type CertifiedHeaderSource=Readonly<{
 boundary:TrainingSnapshotBoundary;baseScopeHash:string;
 snapshot:Readonly<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>;
 generationPin:Readonly<{rulesetVersion:string;keyVersion:string;keyCheck:string;rulesetHash:string}>;
 guards:readonly Statement[];
}>;
const invalid=():never=>{throw Error('ordered_daily_manifest_header_unavailable')};
const whole=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
/** Count the independently guarded population, not a joined/live-contract
 * page. Snapshot of inputs is captured before awaits. Build a plan, never
 * issue header INSERT from here. Caller must execute all statements together. */
export async function prepareOrderedDailyManifestHeader(db:Database,source:CertifiedHeaderSource){
 const b={...source.boundary},s={...source.snapshot},g={...source.generationPin},base=source.baseScopeHash,guards=[...source.guards];
 const id=JSON.stringify(['progression-daily-v1',b.generation,b.season,b.day]);
 if(s.generation!==b.generation||!hex(base)||!hex(s.participants_hash)||!hex(s.rules_hash)||!hex(g.keyCheck)||!hex(g.rulesetHash)||!guards.length)return invalid();
 // Bind exact source bytes again; do not rely on an earlier source read.
 const sourceGuard=abortUnless(db,`SELECT 1 FROM seasons WHERE season_number=? AND generation=? AND participants_hash=? AND rules_hash=? AND snapshot_json=?`,[b.season,s.generation,s.participants_hash,s.rules_hash,s.snapshot_json]);
 const counted=await db.batch([...guards,sourceGuard,db.prepare('SELECT COUNT(*) AS n '+DAILY_ACTIVE_POPULATION)]);
 const count=counted.at(-1)?.results[0]?.n;
 if(!whole(count))return invalid();
 const countGuard=abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) '+DAILY_ACTIVE_POPULATION+')=?',[count]);
 const a=await prepareTrainingSnapshotAdmission(db,b,base,count);
 const genArgs=[b.generation,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash];
 const generationGuard=abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',genArgs);
 const scope=a.kind==='fresh'?a.scopeHash:a.evidence.scopeHash;
 const headerArgs=[id,b.generation,b.season,b.day,b.sourceRevision,scope,count,s.snapshot_json,s.participants_hash,s.rules_hash];
 const headerGuard=abortUnless(db,`SELECT 1 FROM progression_daily_events WHERE event_id=? AND generation=? AND season=? AND day=? AND source_revision=? AND scope_hash=? AND expected_count=? AND source_snapshot_json=? AND source_participants_hash=? AND source_rules_hash=?`,headerArgs);
 const common=[...guards,sourceGuard,countGuard];
 if(a.kind==='existing')return {kind:'existing' as const,eventId:id,scopeHash:scope,expectedCount:count,statements:[...common,generationGuard,...a.evidence.guards,headerGuard]};
 return {kind:'fresh' as const,eventId:id,scopeHash:scope,expectedCount:count,statements:[...common,...a.before,
  db.prepare('INSERT OR IGNORE INTO progression_generation_pins(generation,ruleset_version,draw_key_version,key_check,ruleset_hash) VALUES(?,?,?,?,?)').bind(...genArgs),generationGuard,
  db.prepare('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(...headerArgs),
  ...a.after,headerGuard]};
}
