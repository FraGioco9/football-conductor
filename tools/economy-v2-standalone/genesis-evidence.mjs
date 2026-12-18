import {digest} from './genesis.mjs';
import {openingRosterQuality} from './genesis-quality.mjs';

const scope='synthetic-CC-only';

function financeEvidence(result){
 const {admission,clubs,players}=result;
 if(!admission)return {status:'NOT RUN',activeClubs:null,coveredClubs:null,deficitClubs:null,sumDeficit:null,forecastStressClubs:null,sumForecastDeficit:null,rows:null};

 const statuses=new Map(clubs.map(club=>[club.id,club.status]));
 const expirations=new Map(admission.rows.map(row=>[row.id,[0n,0n,0n]]));
 for(const player of players){
  const {endSeason,annual}=player.contract;
  expirations.get(player.owner)[endSeason-1]+=annual;
 }
 const rows=admission.rows.map(row=>({
  ...row,clubStatus:statuses.get(row.id),
  obligationsByExpiry:expirations.get(row.id).map((annual,index)=>({endSeason:index+1,annual})),
 }));
 return {status:admission.status,activeClubs:admission.activeClubs,coveredClubs:admission.coveredClubs,
  deficitClubs:admission.deficitClubs,sumDeficit:admission.sumDeficit,forecastStressClubs:admission.forecastStressClubs,sumForecastDeficit:admission.sumForecastDeficit,rows};
}

// The preparation result can hold private player snapshots. Export only
// the cohort and ledger evidence needed to distinguish the two gates.
export async function makeGenesisEvidence(seed,revision,result){
 const cohort=result.cohortEvidence??null;
 const admission=result.admission;
 const body={
  schema:'ecov2-s0-evidence-v4',
  scope,seed,revision,
  certification:'NOT_CERTIFIED',
  preparation:{status:result.status,stage:result.stage??'ADMISSION',
   reason:result.reason,slot:result.slot??null,detail:result.detail??null},
  cohort,structuralReadback:result.structuralReadback??{status:result.stage==='POPULATION_READBACK'?'BLOCKED':'NOT RUN'},
  finance:financeEvidence(result),
  quality:result.structuralReadback?.status==='PASS'?openingRosterQuality(result):{status:'NOT RUN'},
  manifestDigest:result.manifestDigest??null,
 };
 return {...body,evidenceDigest:await digest(body)};
}
