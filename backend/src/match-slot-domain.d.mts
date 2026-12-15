import type {MatchSlotKey} from './domain/calendar/match-slot-identity.ts';
import type {DeterministicDomainVersion} from './deterministic-generation-domains.mjs';
export function deriveMatchSlotId(key:MatchSlotKey,version:DeterministicDomainVersion):Promise<string>;
