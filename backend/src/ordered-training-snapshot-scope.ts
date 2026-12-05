/** R3 V2 private pure candidate. Not a DB admission or authority token.
 * Callers must certify the epoch, operation prefix and exact persisted pin.
 * No fallback to a current roster/config or to a legacy scope. */
export type TrainingSnapshotRow=Readonly<{
 event_id:string;generation:string;destination_tick:number;source_revision:number;
 operation_watermark:number;training_revisions_json:string;policy_version:string;
}>;
export type TrainingSnapshotBoundary=Readonly<{
 generation:string;season:number;day:number;sourceRevision:number;
}>;
const invalid=():never=>{throw Error('invalid_daily_training_snapshot')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const club=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const hex=/^[0-9a-f]{64}$/;
/** Exactly the stored, deterministic SQL config map. Absent = no config at
 * cutoff, never consult latest; revision zero is a genuine existing config. */
export function bindTrainingSnapshot(boundary:TrainingSnapshotBoundary,row:TrainingSnapshotRow){
 if(!boundary||!row||typeof boundary.generation!=='string'||!uuid.test(boundary.generation)||
  !whole(boundary.season,1)||!whole(boundary.day,1)||boundary.day>56||!whole(boundary.sourceRevision)||boundary.sourceRevision>=Number.MAX_SAFE_INTEGER)return invalid();
 const tick=(boundary.season-1)*56+boundary.day-1;
 const id=JSON.stringify(['progression-daily-v1',boundary.generation,boundary.season,boundary.day]);
 if(!whole(tick)||row.event_id!==id||row.generation!==boundary.generation||row.destination_tick!==tick||row.source_revision!==boundary.sourceRevision||
  !whole(row.operation_watermark)||row.policy_version!=='daily-training-snapshot-v2'||typeof row.training_revisions_json!=='string'||row.training_revisions_json.length>12000)return invalid();
 let raw:unknown;try{raw=JSON.parse(row.training_revisions_json)}catch{return invalid()}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();
 const keys=Object.keys(raw).sort(),values=raw as Record<string,unknown>;
 if(keys.length>320)return invalid();
 const pairs=keys.map(k=>{const revision=values[k];if(!club.test(k)||!whole(revision))return invalid();return Object.freeze([k,revision] as const)});
 // Re-serialize to reject duplicate keys, alternate order, or noncanonical bytes.
 if(JSON.stringify(Object.fromEntries(pairs))!==row.training_revisions_json)return invalid();
 return Object.freeze({eventId:id,generation:row.generation,destinationTick:tick,sourceRevision:boundary.sourceRevision,
  operationWatermark:row.operation_watermark,policyVersion:row.policy_version,revisions:Object.freeze(pairs)});
}
export function trainingSnapshotScopeInput(baseScopeHash:string,boundary:TrainingSnapshotBoundary,row:TrainingSnapshotRow){
 if(typeof baseScopeHash!=='string'||!hex.test(baseScopeHash))return invalid();
 const p=bindTrainingSnapshot(boundary,row);
 // Call progressionDigest on this tuple. This domain is distinct from v1.
 return Object.freeze(['fa-daily-admission-v2',baseScopeHash,p.eventId,p.generation,p.destinationTick,p.sourceRevision,p.operationWatermark,p.policyVersion,p.revisions] as const);
}
export function pinnedTrainingRevision(boundary:TrainingSnapshotBoundary,row:TrainingSnapshotRow,clubKey:string){
 if(typeof clubKey!=='string'||!club.test(clubKey))return invalid();
 return bindTrainingSnapshot(boundary,row).revisions.find(([key])=>key===clubKey)?.[1]??null;
}
