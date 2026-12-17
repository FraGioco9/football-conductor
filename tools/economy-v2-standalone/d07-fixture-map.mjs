// Links a narrowly scoped test to the decisions it exercises. A green
// fixture is evidence for part of a decision, never certification.
export const fixtures=[
 ['contracts.test.cjs',[
  ['D03 salary anchors and raw-band half-up, preserve off-grid floor',['D03A','D03C','D03D']],
  ['D04E TIME split and half-up conserve annual group',['D04E','TIMEB']],
  ['D04 zero points are unissued, not redistributed',['D04A','D04D']],
  ['ledger rejects imbalance',['D04F']],
  ['TIME transitions, market boundaries, 55 Natural',['TIMEA','TIMEB','TIMED','TIMEE']],
  ['retained matching maximizes covered above-cap slots and preserves all retained players',['D02F','G0-R-E1']],
  ['D07/D05A-C checks dated coverage against an independent cash forecast',['D05A','D05B','D05C']],
  ['D07/D05D rejects two individually affordable bids when combined coverage fails',['D05D']],
  ['D07/D05H credits only eligible rights at the cutoff and preserves protected cash',['D05B','D05H']],
  ['G1 rejects an insolvent option at its deadline and never charges its sale fee',['D05E','D05G']],
  ['assigning a human to an inactive club does not activate its sporting membership',['D01D','D06A']],
  ['D06H charges extra Academy against one 80% cycle balance',['D06H']],
  ['Academy preflight permits the free slot despite debt and rejects stale or paid admissions',['D06E','G0-R-D1']],
  ['V2.28A combines current and deferred indemnities after a consensual early loan return',['D04E','D05E','D05G','D06F']],
  ['F1 matching distinct players; absence of A3 cannot pass',['D06D']],
  ['F1 exact comparison and legal no-op',['D06C','G0-R-F1']],
 ]],
 ['g1-dispatch.test.mjs',[
  ['sealed G56 settlement and exact G1 opening replay through the standalone dispatcher',['D01B','D01C','D01D','D04F','D07E','TIMEG']],
  ['D07E G1 retirement clears future salary and registration exactly once',['D07E','TIMEG']],
  ['D07/D01E honors domestic 3+3 and the sole eligible holder without inventing a title',['D01E','G0-R-B1']],
  ['D07/D01E rejects contradictory playoff and title evidence and holds a domestic vacancy',['D01E']],
  ['a binding deferred renewal activates once when the loan ends at G1',['D03A','D05E','D06F']],
  ['a G55 termination settles at G1 without paying an expired term twice',['D04E','D05E','TIMEG']],
  ['a third-party transfer agreed during a simple loan settles after the G1 return',['D05E','D07E']],
 ]],
 ['genesis-finance.test.mjs',[
  ['D07/D05F compares every club to an independent opening cash forecast',['D05F','D07C']],
  ['D07/D05F rejects a one-CC cash fault, a moved guarantee and an inactive opening balance',['D05F','D07C']],
  ['S0 evidence preserves a preparation failure without claiming D05F',['D05F','D07C']],
 ]],
 ['genesis-population.test.mjs',[
  ['D07/D01A checks all 320 opening ranks, status brackets and active membership',['D01A','D01C']],
  ['D07/D02A-D02D checks all opening role, age and tier quotas',['D02A','D02C','D02D']],
  ['D07/D02B verifies bounded canonical opening samples and provenance for all primary roles',['D02B','G0-R-C1']],
  ['D07/D02E admits a mature profile above both age-16 generation limits',['D02E','D07C']],
  ['D07/D02G checks opening contract durations and unsponsored salary anchors',['D02G']],
 ]],
 ['knockout-adapter.test.mjs',[
  ['D07/D04B rejects a malformed administrative league receipt before seeding',['D04B','G0-R-B1']],
  ['D07/D04C preserves bye advancement and both finalist rewards without a title',['D04C','G0-R-B1']],
  ['D07/D04C rejects malformed scores on deciding knockout receipts',['D04C','G0-R-B1']],
  ['D07/D01E keeps a final bye on HOLD without inferring the title',['D01E']],
 ]],
 ['maturation-cohort.test.mjs',[
  ['empirical samples are permuted within age, role and tier without replacement',['D02E']],
  ['retained primary and secondary nationality and empirical quality condition the slot',['D02F','G0-R-E1']],
 ]],
 ['policy-h2h.test.mjs',[
  ['D07/D03B freezes the ordinary transfer salary with its previous-wage floor',['D03B']],
  ['D07/D06G only books a beneficial exit with existing positional cover',['D06G']],
  ['D07/D06G reserves positional depth for a binding exit',['D06G']],
  ['D07/D06A protects seller depth across binding transfers and loans',['D06A','G0-R-F1']],
  ['D07/D06A protects seller depth across a binding early loan return',['D06A','D06F','G0-R-F1']],
  ['D07/D06A protects legal XI across a binding deregistration',['D06A','G0-R-F1']],
  ['D07/D06A protects registered role coverage even with eleven players remaining',['D06A','G0-R-F1']],
  ['D07/D06F scores all contract seasons while keeping the coverage horizon',['D06C','D06F']],
  ['D07/D06F prefers the age-band term only on equivalent offers',['D06C','D06F']],
  ['H2H proxy confirms a lawful transfer with an independent seller check',['D06A','D06C','G0-R-F1']],
  ['private aptitude and progression perturbations leave equal guard inputs and policy decisions unchanged',['D06B']],
 ]],
 ['replay-report.test.mjs',[
  ['offline replay applies a participation receipt and rejects rehashed changes to opening authority',['D07G','TIMEH']],
 ]],
];

export const limits={
 D01D:'Administrative or automatic reactivation is rejected. Authorized admission remains outside the standalone runtime.',
 D02B:'Fourteen bounded C01 profiles exercise initial invariants. Full-cohort distributions remain NOT RUN.',
 D02E:'An age-30 fixture reaches suitability 97 through canonical maturation. Full S0 population evidence is reported separately.',
 D05F:'Generated-population admission remains NOT RUN.',
 D07C:'Full S0 generated-population certification remains open.',
 D07G:'The desktop file replay has separate Chromium evidence in General.',
 'G0-R-A3':'Ordinary Sporting Experience remains deferred.',
};
