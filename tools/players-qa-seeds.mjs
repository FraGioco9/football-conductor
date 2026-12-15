/** Explicit cohort versions. Historical seed values are immutable replay inputs. */
const cohorts=Object.freeze({
 v1:Object.freeze({official:'fa-official-trial-01',
  audit:Object.freeze(['fa-official-trial-01','fa-audit-independent-02','fa-audit-independent-03']),
  phase1:Object.freeze(['fa-official-trial-01','fa-phase1-independent-02','fa-phase1-independent-03'])}),
 v2:Object.freeze({official:'fc-official-trial-02',
  audit:Object.freeze(['fc-official-trial-02','fc-audit-independent-02-v2','fc-audit-independent-03-v2']),
  phase1:Object.freeze(['fc-official-trial-02','fc-phase1-independent-02-v2','fc-phase1-independent-03-v2'])})
});
export function playerQaCohort(version='v2'){
 if(!Object.hasOwn(cohorts,version))throw Error('Unknown player QA cohort version');
 return cohorts[version];
}
export function playerQaCohortFromArgs(args){
 const indices=args.flatMap((arg,i)=>arg==='--cohort'?[i]:[]);
 if(indices.length>1||indices.length===1&&!args[indices[0]+1])throw Error('Expected one --cohort v1|v2');
 return playerQaCohort(indices.length?args[indices[0]+1]:'v2');
}
