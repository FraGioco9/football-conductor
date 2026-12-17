import type {Database} from './database.ts';
export type DeterministicDomainVersion=1|2;
export function requireDomainVersion(value:unknown):DeterministicDomainVersion;
export function readDeterministicGenerationDomains(db:Database,generation:string):Promise<Readonly<{matchSlotVersion:DeterministicDomainVersion;progressionVersion:DeterministicDomainVersion}>>;
