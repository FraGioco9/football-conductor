export interface PayrollContract {id:number;playerId:number;clubKey:string;generation:string;startTick:number;endTick:number}
export interface PayrollClaim {id:string;generation:string;contractId:number;playerId:number;clubKey:string;season:number;day:28|56;fromTick:number;toTick:number;annualSalaryBaseCc:number;dueBaseCc:number;previousPaidBaseCc:number}
export function planContractClaims(contract:PayrollContract,season:number,day:28|56,effectiveAnnualSalary:number):PayrollClaim[];
export function allocateClubPayroll(clubKey:string,claims:readonly PayrollClaim[],cashBaseCc:number,season:number,day:28|56,generation:string):{clubKey:string;generation:string;season:number;day:28|56;cashBaseCc:number;remainingCashBaseCc:number;dueBaseCc:number;paidBaseCc:number;arrearsBaseCc:number;allocations:(PayrollClaim&{paidBaseCc:number;arrearsBaseCc:number})[]};
export function nextPaydayAffordability(input:{uncommittedCash:number;uncreditedGuaranteedParticipation:number;committedUncoveredWages:number;arrears:number;newDue:number}):{signable:boolean;requiredBaseCc:number;additionalCashHoldBaseCc:number};

export function guaranteedParticipationForClub(bindings:readonly {competitionId:string;clubIds:readonly string[]}[],clubKey:string,day:28|56,rewardVersion?:string):number;
