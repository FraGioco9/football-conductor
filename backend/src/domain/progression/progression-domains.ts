/** Explicit historical and canonical hash domains. Existing persisted V1
 * preimages remain byte-for-byte identical; new generations use V2.
 * Numerical ruleset versions, event IDs, XP units and receipt keys are distinct
 * from this domain version and are not rewritten.
 */
import {requireDomainVersion,type DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
const domains=Object.freeze({
 draw:['fa-progression-draw-v1','fc-progression-draw-v2'],
 ruleset:['fa-progression-ruleset-v1','fc-progression-ruleset-v2'],
 keyCheck:['fa-progression-key-check-v1','fc-progression-key-check-v2'],
 baseline:['fa-progression-baseline-v1','fc-progression-baseline-v2'],
 naturalRules:['fa-natural-rules-v1','fc-natural-rules-v2'],
 admission:['fa-daily-admission-v1','fc-daily-admission-v2'],
 trainingPlayer:['fa-training-player-v1','fc-training-player-v2'],
 manifest:['fa-daily-manifest-v1','fc-daily-manifest-v2'],
 manifestUnit:['fa-daily-manifest-unit-v1','fc-daily-manifest-unit-v2'],
 reconcilePage:['fa-daily-reconcile-page-v1','fc-daily-reconcile-page-v2'],
 reconcileUnit:['fa-daily-reconcile-unit-v1','fc-daily-reconcile-unit-v2'],
 reconcile:['fa-daily-reconcile-v1','fc-daily-reconcile-v2'],
 reconcileRange:['fa-daily-reconcile-range-v1','fc-daily-reconcile-range-v2'],
 destinationCandidate:['fa-destination-candidate-v2','fc-destination-candidate-v3'],
 state:['fa-progression-state-v1','fc-progression-state-v2'],
 history:['fa-daily-history-v1','fc-daily-history-v2'],
 projectedDerived:['fa-daily-projected-derived-v1','fc-daily-projected-derived-v2'],
 staleDerived:['fa-daily-stale-derived-v1','fc-daily-stale-derived-v2'],
 isolatedJointEvent:['fa-isolated-joint-event-v1','fc-isolated-joint-event-v2'],
 isolatedNaturalEvent:['fa-isolated-natural-event-v1','fc-isolated-natural-event-v2'],
 trainingRoster:['fa-training-roster-v1','fc-training-roster-v2'],
 destinationTrainingCandidate:['fa-destination-training-candidate-v1','fc-destination-training-candidate-v2'],
 trainingFreeze:['fa-training-freeze-v1','fc-training-freeze-v2'],
 jointDailyRules:['fa-joint-daily-rules-v1','fc-joint-daily-rules-v2']
} as const);
export type ProgressionDomain=keyof typeof domains;
export function progressionPreimage(domain:ProgressionDomain,version:DeterministicDomainVersion,parts:readonly unknown[]){
 if(!Object.hasOwn(domains,domain))throw Error('Unknown progression domain');
 return [domains[domain][requireDomainVersion(version)-1],...parts];
}
