// Private S0 empirical observations. The pairing preserves joint samples
// of aptitude and matured quality without reusing identity or progression XP.
const stratum=row=>JSON.stringify([row.age,row.role,row.tier]);
const need=(valid,message)=>{if(!valid)throw Error(message);};

export function cohortStrata(observations){
 const groups=new Map(),ids=new Set();
 for(const row of observations){
  need(typeof row.id==='string'&&!ids.has(row.id)&&row.referenceOnly===true&&
   Number.isInteger(row.target)&&row.target>=1&&row.target<=99&&
   Number.isInteger(row.aptitude)&&row.aptitude>=1&&row.aptitude<=99,'invalid maturation observation');
  ids.add(row.id);
  const key=stratum(row);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 return groups;
}

export async function assignReferenceObservations(slots,cohort,order){
 const groups=new Map(),seen=new Set(),assigned=new Map();
 for(const slot of slots){
  need(!seen.has(slot.id),'duplicate reference slot');
  seen.add(slot.id);
  const key=stratum(slot);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(slot);
 }
 need(groups.size===cohort.size,'maturation stratum coverage');
 for(const [key,group] of groups){
  const samples=cohort.get(key);
  need(samples?.length===group.length,'maturation stratum cardinality');
  const recipients=await order(group,key,'slots'),observations=await order(samples,key,'observations');
  for(const [original,permuted] of [[group,recipients],[samples,observations]]){
   const members=new Map(original.map(row=>[row.id,row]));
   need(permuted.length===members.size&&new Set(permuted.map(row=>row.id)).size===members.size&&
    permuted.every(row=>members.get(row.id)===row),'invalid empirical pairing order');
  }
  const scores=samples.map(row=>row.target);
  const minimum=Math.min(...scores),maximum=Math.max(...scores);
  for(const [i,slot] of recipients.entries())assigned.set(slot.id,{observation:observations[i],minimum,maximum});
 }
 return assigned;
}

export function retainedFitsSlot(player,slot,reference,quality){
 return Boolean(reference&&player.age===slot.age&&player.primaryRole===slot.role&&
  (player.originTier===null||player.originTier===slot.tier)&&
  player.nationality===reference.observation.nationality&&
  player.secondaryNationality===reference.observation.secondaryNationality&&
  Number.isInteger(quality)&&quality>=reference.minimum&&quality<=reference.maximum);
}
