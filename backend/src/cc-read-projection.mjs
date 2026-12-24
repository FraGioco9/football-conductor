import {CC_DENOMINATION,baseToCc,nullableBaseToCc} from '../../assets/cc-denomination.mjs';
/** #891: explicit CC read projection from canonical base units.
 * Already projected amounts are never accepted as inputs. */
const version=CC_DENOMINATION.version;
export const CC_DETAIL_HEADERS=Object.freeze({'X-FC-CC-Denomination':version});
function rename(row,pairs,convert=value=>value){
 const result={...row};
 for(const [from,to] of pairs){
  if(Object.hasOwn(result,to))throw new TypeError('invalid_cc_projection');
  if(Object.hasOwn(result,from)){result[to]=result[from]===undefined?undefined:convert(result[from]);delete result[from];}
 }
 return result;
}
function baseMarker(data){
 if(Object.hasOwn(data,'arcDenomination')||Object.hasOwn(data,'ccDenomination'))throw new TypeError('invalid_cc_projection');
 return {...data,ccDenomination:version};
}
const ccInteger=nullableBaseToCc;
function ccDecimal(value){
 if(value===null)return null;
 if(typeof value!=='string'||!/^(-?[1-9][0-9]*|0)$/.test(value))throw new TypeError('invalid_cc_amount');
 return String(baseToCc(Number(value)));
}
const ccPlayer=row=>{
 if(Object.hasOwn(row,'market_value_arc'))throw new TypeError('invalid_cc_projection');
 return rename(row,[['marketValueBaseCc','market_value_cc']],ccInteger);
};
// #1159: provisional opening salaries are already whole public CC and never scale.
function ccProvisional(row){
 return rename(row,['currentSeasonalSalary','salaryPerSeason','annualSalary'].map(name=>[name+'ProvisionalCc',name+'Cc']).filter(([from])=>Object.hasOwn(row,from)),value=>{
  if(!Number.isSafeInteger(value)||value<1)throw new TypeError('invalid_cc_amount');
  return value;
 });
}
// The contract API accepts only canonical base-unit facts, never retired fields.
function ccContract(row,pairs){
 if(Object.keys(row).some(key=>/^(?:signedSalary|currentSeasonalSalary|earnedThisSeason|paidThisSeason|salaryPerSeason|annualSalary|minimum|reference|maximum)Arc$/.test(key)))throw new TypeError('invalid_cc_projection');
 return ccProvisional(rename(row,pairs,ccInteger));
}
// Only canonical base-unit facts may enter monetary projections.
function ccEconomyRow(row,pairs){
 if(pairs.some(([from])=>Object.hasOwn(row,from.replace(/BaseCc$/,'Arc'))))throw new TypeError('invalid_cc_projection');
 return rename(row,pairs,ccDecimal);
}
const ccBalance=row=>ccEconomyRow(row,[['balanceBaseCc','balanceCc'],['heldBaseCc','heldCc'],['availableBaseCc','availableCc']]);
/** Canonical base reads only. All monetary values scale exactly once. */
export function projectCcPlayers(data){return {...baseMarker(data),players:data.players.map(row=>{
 const player=ccPlayer(row);
 return Object.hasOwn(row,'contract')?{...player,contract:ccContract(row.contract,[['currentSeasonalSalaryBaseCc','currentSeasonalSalaryCc']])}:player;
})};}
export function projectCcDetail(data){
 if(Object.hasOwn(data,'arcDenomination')||Object.hasOwn(data,'ccDenomination'))throw new TypeError('invalid_cc_projection');
 return {...data,player:ccPlayer(data.player),contract:ccContract(data.contract,[['salaryPerSeasonBaseCc','salaryPerSeasonCc'],['paidThisSeasonBaseCc','paidThisSeasonCc']])};
}
export function projectCcRosterContracts(data){return {...baseMarker(data),players:data.players.map(row=>({...ccPlayer(row),contract:ccContract(row.contract,[['currentSeasonalSalaryBaseCc','currentSeasonalSalaryCc']])}))};}
export function projectCcContractList(data){return {...baseMarker(data),players:data.players.map(row=>({...row,contract:row.contract===null?null:ccContract(row.contract,[['annualSalaryBaseCc','annualSalaryCc']])}))};}
export function projectCcContractQuote(data){return ccContract(baseMarker(data),[['minimumBaseCc','minimumCc'],['referenceBaseCc','referenceCc'],['maximumBaseCc','maximumCc'],['annualSalaryBaseCc','annualSalaryCc']]);}
export function projectCcDraft(data){return {...baseMarker(data),candidates:data.candidates.map(ccPlayer)};}
function ccPaydayRows(data){return {
 rewards:{...data.rewards,rows:data.rewards.rows.map(row=>ccEconomyRow(row,[['forecastBaseCc','forecastCc'],['creditedBaseCc','creditedCc']]))},
 payroll:{...data.payroll,rows:data.payroll.rows.map(row=>ccEconomyRow(row,[['earnedBaseCc','earnedCc'],['paidBaseCc','paidCc'],['humanPaidBaseCc','humanPaidCc'],['aiPaidBaseCc','aiPaidCc'],['outstandingBaseCc','outstandingCc'],['pendingBaseCc','pendingCc'],['arrearsBaseCc','arrearsCc']]))}

};}
export function projectCcEconomyPeriods(data){return {...baseMarker(data),...ccPaydayRows(data)};}
export function projectCcEconomySummary(data){return {...baseMarker(data),accounts:data.accounts.map(ccBalance),
 genesis:ccEconomyRow(data.genesis,[['plannedBaseCc','plannedCc'],['issuedBaseCc','issuedCc'],['clubCapitalBaseCc','clubCapitalCc'],['plannedFreeReserveBaseCc','plannedFreeReserveCc']]),
 ...ccPaydayRows(data)
};}
export function projectCcEconomyReconciliation(data){return {...baseMarker(data),report:ccEconomyRow(data.report,[['stockBaseCc','stockCc'],['netIssuedBaseCc','netIssuedCc']])};}
export function projectCcEconomyClubs(data){return {...baseMarker(data),rows:data.rows.map(ccBalance)};}
export function projectCcEconomyLedger(data){return {...baseMarker(data),rows:data.rows.map(row=>ccEconomyRow(row,[['amountBaseCc','amountCc']]))};}
