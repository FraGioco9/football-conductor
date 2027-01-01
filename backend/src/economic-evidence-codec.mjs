/** Stable evidence serialization. Persisted monetary amounts are whole CC. */
export function ledgerLinesV1(lines){
 return lines.map(({accountId,amountCc})=>({accountId,amountCc}));
}
export function encodeLedgerLinesV1(lines){
 return JSON.stringify(ledgerLinesV1(lines));
}
export function encodeLedgerIntentV1(i){
 // Preserve original property order: this is JSON.stringify, NOT canonical JSON.
 return JSON.stringify({businessKey:i.businessKey,requestKey:i.requestKey,purpose:i.purpose,actorKind:i.actorKind,actorId:i.actorId,
  configVersion:i.configVersion,sourceId:i.sourceId,generation:i.generation,season:i.season,day:i.day,
  reversalOf:i.reversalOf,holdId:i.holdId,lines:ledgerLinesV1(i.lines)});
}
export function payrollCompletionV1({runId,seal,plannedCc,paidCc,arrearsCc,receipts}){
 // Caller applies the existing sorted-key canonicalHash.
 return {runId,seal,plannedCc,paidCc,arrearsCc,receipts};
}
export function encodeOpeningContractQuoteV1(q){
 // Quote evidence is hashed as ordered JSON.
 return JSON.stringify({kind:'opening-contract-quote-v1',generation:q.generation,revision:q.revision,club:q.club,id:q.id,duration:q.duration,
  playerPayloadHash:q.playerPayloadHash,salaryFormulaVersion:q.salaryFormulaVersion,forecastVersion:q.forecastVersion,
  expectedAnnualRewardsCc:q.expectedAnnualRewardsCc,financeVersion:q.financeVersion,bounds:q.bounds,newDue:q.newDue,committed:q.committed,availableCc:q.availableCc});
}

// Reward digest preimages use the same whole-CC denomination as the ledger.
export function rewardManifestV1(configVersion,p){
 return {schemaVersion:1,configVersion,plan:{
  generation:p.generation,season:p.season,day:p.day,rewardVersion:p.rewardVersion,evidenceHash:p.evidenceHash,
  annualBudgetCc:p.annualBudgetBaseCc,startingHoldCc:p.startingHoldBaseCc,totalCc:p.totalBaseCc,endingHoldCc:p.endingHoldBaseCc,
  rows:p.rows.map(r=>({businessKey:r.businessKey,competitionId:r.competitionId,clubKey:r.clubKey,component:r.component,amountCc:r.amountBaseCc}))
 }};
}
export function rewardCompletionV1(i){
 return {schemaVersion:1,generation:i.generation,season:i.season,day:i.day,manifestHash:i.manifestHash,
  priorManifestHash:i.priorManifestHash,holdId:i.holdId,holdRemainingCc:i.holdRemainingBaseCc,paidCc:i.paidBaseCc,
  receipts:i.receipts.map(row=>({id:row.id,businessKey:row.business_key,requestHash:row.request_hash}))};
}
