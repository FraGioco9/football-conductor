import {requireDomainVersion} from './deterministic-generation-domains.mjs';
/** V1 is an immutable historical preimage; V2 keeps the external m1_ shape
 * and changes only the domain for a new pinned generation. */
const domains=Object.freeze({1:'football-architect-match-slot-v1',2:'football-conductor-match-slot-v2'});
export async function deriveMatchSlotId(key,version){
 const domain=domains[requireDomainVersion(version)];
 const tuple=[domain,key.generation.toLowerCase(),key.season,key.competitionId,key.phaseId,key.slotId];
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(tuple))));
 return 'm1_'+Array.from(bytes.slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
}
