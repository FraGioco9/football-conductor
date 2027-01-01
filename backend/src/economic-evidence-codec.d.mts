export type CanonicalLedgerLine = Readonly<{accountId:string;amountCc:number}>;
export type CanonicalLedgerIntent = Readonly<{
 businessKey:string;requestKey:string;purpose:string;actorKind:string;actorId:string;configVersion:string;sourceId:string;
 generation:string|null;season:number|null;day:number|null;reversalOf:string|null;holdId:string|null;lines:readonly CanonicalLedgerLine[];
}>;
export function ledgerLinesV1(lines:readonly CanonicalLedgerLine[]):{accountId:string;amountCc:number}[];
export function encodeLedgerLinesV1(lines:readonly CanonicalLedgerLine[]):string;
export function encodeLedgerIntentV1(intent:CanonicalLedgerIntent):string;
export function payrollCompletionV1(input:{runId:string;seal:unknown;plannedCc:number;paidCc:number;arrearsCc:number;receipts:unknown}):{
 runId:string;seal:unknown;plannedCc:number;paidCc:number;arrearsCc:number;receipts:unknown
};
export function encodeOpeningContractQuoteV1(input:{generation:string;revision:number;club:string;id:number;duration:number;playerPayloadHash:string;salaryFormulaVersion:string;forecastVersion:string;expectedAnnualRewardsCc:number|null;financeVersion:string;bounds:unknown;newDue:number;committed:number;availableCc:number}):string;

export function rewardManifestV1(configVersion:string,plan:import('./reward-settlement-plan.mjs').RewardPlan):unknown;
export function rewardCompletionV1(input:{generation:string;season:number;day:28|56;manifestHash:string;priorManifestHash:string|null;holdId:string;holdRemainingBaseCc:number;paidBaseCc:number|null;receipts:readonly {id:unknown;business_key:unknown;request_hash:unknown}[]}):unknown;
