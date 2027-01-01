export const ECONOMY_V2_SALARY_POLICY:string;
export function economyV2SalaryRequest(suitability:number,term:number,factorPpm:number,effectivePreviousSalary?:number|null):number;
export function economyV2OpeningSalary(player:{attributes:Readonly<Record<string,number>>;primary_position:string},term:number,runKey:string,playerId:number):number;
export function economyV2RenewalSalary(player:{attributes:Readonly<Record<string,number>>;primary_position:string},term:number,generation:string,season:number,playerId:number,previousSalary:number):number;
