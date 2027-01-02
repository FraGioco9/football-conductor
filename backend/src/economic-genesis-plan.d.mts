import type {LedgerIntent,EconomicHold} from './economic-ledger.ts';
export type GenesisInput={version:string;rewardVersion?:string;clubs:readonly {clubKey:string;amountBaseCc:number}[];freeReserveBaseCc:number;issuanceLimitBaseCc:number};
export type GenesisPlan=Readonly<{
 version:string;status:'draft';clubs:readonly Readonly<{clubKey:string;amountBaseCc:number}>[];
 clubCapitalBaseCc:number;freeReserveBaseCc:number;annualRewardsBaseCc:number;rewardVersion:string;
 reserveAfterFundingBaseCc:number;grossGenesisBaseCc:number;issuanceLimitBaseCc:number;
 policy:Readonly<{genesisReserveBaseCc:number;issuanceLimitBaseCc:number;clubOpeningJson:string;rulesJson:string}>;
 intents:readonly LedgerIntent[];
}>;
export function planEconomicGenesis(input:GenesisInput):GenesisPlan;
export function inspectGenesisReceipts(plan:GenesisPlan,receipts:readonly unknown[]):Readonly<{
 state:'uninitialized'|'funding'|'funded-unverified';genesisPosted:boolean;fundedClubs:number;fundedBaseCc:number;
 pendingClubs:number;expectedReserveBaseCc:number;pending:readonly LedgerIntent[];
}>;
export function planGenesisRewardHold(plan:GenesisPlan,generation:string,season:number):EconomicHold;
