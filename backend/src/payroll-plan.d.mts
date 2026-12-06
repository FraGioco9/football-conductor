export interface PayrollContract {id:number;playerId:number;clubKey:string;generation:string;startTick:number;endTick:number}
export interface PayrollMandate {id:number;playerId:number;generation:string;accountId:string;startTick:number;endTick:number|null}
export interface PayrollClaim {id:string;generation:string;contractId:number;playerId:number;clubKey:string;season:number;day:28|56;fromTick:number;toTick:number;annualSalaryBaseCc:number;mandateId:number|null;accountId:string|null;dueBaseCc:number;previousPaidBaseCc:number}
export function planContractClaims(contract:PayrollContract,mandates:readonly PayrollMandate[],season:number,day:28|56,effectiveAnnualSalary:number):PayrollClaim[];
/** Independently certified sealed-day projection. Null contract earns nothing. */
export interface SealedPayrollDay {readonly tick:number;readonly contract:Readonly<{id:number;clubKey:string;annualSalaryBaseCc:number}>|null;readonly mandate:Readonly<{id:number;accountId:string}>|null}
export function planSealedPlayerClaims(generation:string,playerId:number,season:number,day:28|56,days:readonly SealedPayrollDay[]):PayrollClaim[];
export function allocateClubPayroll(clubKey:string,claims:readonly PayrollClaim[],cashBaseCc:number,season:number,day:28|56,generation:string):{clubKey:string;generation:string;season:number;day:28|56;cashBaseCc:number;remainingCashBaseCc:number;dueBaseCc:number;paidBaseCc:number;arrearsBaseCc:number;allocations:(PayrollClaim&{paidBaseCc:number;arrearsBaseCc:number})[]};
export function nextPaydayAffordability(input:{uncommittedCash:number;uncreditedGuaranteedParticipation:number;committedUncoveredWages:number;arrears:number;newDue:number}):{signable:boolean;requiredBaseCc:number;additionalCashHoldBaseCc:number};

export function guaranteedParticipationForClub(bindings:readonly {competitionId:string;clubIds:readonly string[]}[],clubKey:string,day:28|56):number;
