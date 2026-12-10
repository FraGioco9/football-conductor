import clubs from '../../data/clubs.json' with {type:'json'};

// GEN-FORMATION-01: club identity, not current employment or birthplace.
const countryCodes=Object.freeze({BR:'BRA',DE:'GER',ENG:'ENG',ES:'ESP',FR:'FRA',IT:'ITA',NL:'NED',PT:'POR'});
const all=Object.freeze(clubs.map(c=>Object.freeze({id:c.countryId+'-'+c.clubId,nationality:countryCodes[c.countryId]})));
const ids=new Set(all.map(c=>c.id));
if(all.length!==320||ids.size!==320||all.some(c=>!c.nationality))throw Error('Invalid formation club catalogue');
export function isFormationClubId(value){return typeof value==='string'&&ids.has(value);}
function index(rng,n){
 const value=rng();
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>=1)throw Error('Invalid formation club random draw');
 return Math.floor(value*n);
}
export function selectFormationClub({primaryNationality,secondaryNationality,selectedClubId},rng){
 if(selectedClubId!==undefined&&selectedClubId!==null){
  if(!isFormationClubId(selectedClubId))throw Error('Unknown formation club');
  return selectedClubId;
 }
 const primary=all.filter(c=>c.nationality===primaryNationality);
 const secondary=all.filter(c=>c.nationality===secondaryNationality);
 const eligible=primary.length?primary:secondary.length?secondary:all;
 return eligible[index(rng,eligible.length)].id;
}
// Existing profiles only: one-time assignment with an exact half (rounded down)
// of unassigned players with a verified current club in the current-club branch.
// Existing formation IDs are never changed; no current club uses the fallback.
export function backfillFormationClubs(players,rng=Math.random){
 if(!Array.isArray(players))throw Error('Expected player JSON array');
 const eligible=[];
 const out=players.map((p,i)=>{
  if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.nationality!=='string')throw Error('Invalid player record at '+i);
  if(p.formationClubId!=null&&!isFormationClubId(p.formationClubId))throw Error('Invalid existing formation club at '+i);
  if(p.clubKey!=null&&!isFormationClubId(p.clubKey))throw Error('Invalid current club at '+i);
  if(p.formationClubId==null&&p.clubKey!=null)eligible.push(i);
  return {...p};
 });
 for(let i=eligible.length-1;i>0;i--){
  const j=index(rng,i+1);[eligible[i],eligible[j]]=[eligible[j],eligible[i]];
 }
 const currentBranch=new Set(eligible.slice(0,Math.floor(eligible.length/2)));
 const counts={preserved:0,currentClub:0,random:0,withoutCurrentClub:0};
 for(let i=0;i<out.length;i++){
  const p=out[i];
  if(p.formationClubId!=null){counts.preserved++;continue;}
  if(currentBranch.has(i)){p.formationClubId=p.clubKey;counts.currentClub++;continue;}
  p.formationClubId=selectFormationClub({primaryNationality:p.nationality,secondaryNationality:p.secondary_nationality},rng);
  counts.random++;if(p.clubKey==null)counts.withoutCurrentClub++;
 }
 return {players:out,counts};
}
