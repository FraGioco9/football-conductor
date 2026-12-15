/** The durable generation pin selects hash domains, never caller input. */
export function requireDomainVersion(value){
 if(value!==1&&value!==2)throw new TypeError('Invalid deterministic domain version');
 return value;
}
export async function readDeterministicGenerationDomains(db,generation){
 const row=await db.prepare('SELECT match_slot_version,progression_version FROM deterministic_generation_domains WHERE generation=?').bind(generation).first();
 if(!row)throw Error('Missing deterministic generation domain pin');
 return Object.freeze({matchSlotVersion:requireDomainVersion(row.match_slot_version),progressionVersion:requireDomainVersion(row.progression_version)});
}
