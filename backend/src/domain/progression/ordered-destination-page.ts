/** R3 V2 REVIEW ONLY. Bounded Pending manifest input; not a writer or
 * authorization. Source must be derived by the canonical F4 source reader.
 * Every returned guard must accompany the actual manifest mutation. */
import type {Database} from '../../database.ts';
import {isTrainingDay} from './training-daily.ts';
import {readOrderedDailyMembers} from './ordered-daily-members.ts';
import {readOrderedDailyClub,orderedDailyClubMember} from './ordered-daily-club.ts';
type Source=Parameters<typeof readOrderedDailyMembers>[1];
const invalid=():never=>{throw Error('ordered_destination_page_unavailable')};
// Match the existing F4 destination computation batch size, not the larger
// inventory page size. No shared cache between pages or after XP application.
export const ORDERED_DESTINATION_PAGE_SIZE=10;
export async function prepareOrderedDestinationPage(db:Database,source:Source,afterPlayerId=0,limit=ORDERED_DESTINATION_PAGE_SIZE){
 if(!Number.isSafeInteger(limit)||limit<1||limit>ORDERED_DESTINATION_PAGE_SIZE)return invalid();
 const s={boundary:{...source.boundary},baseScopeHash:source.baseScopeHash,activeClubs:[...source.activeClubs],training:source.training,generationPin:{...source.generationPin},guards:[...source.guards]};
 if(s.training!==isTrainingDay(s.boundary.day))return invalid();
 const admission=await readOrderedDailyMembers(db,s,afterPlayerId,limit);
 const {page}=admission;
 const clubs=new Map<string,Awaited<ReturnType<typeof readOrderedDailyClub>>>();
 for(const m of page.members){
  if(m.initialization!=='present')return invalid();
  if(m.trainingClub!==null&&!clubs.has(m.trainingClub))clubs.set(m.trainingClub,await readOrderedDailyClub(db,s,m.trainingClub));
 }
 const units=page.members.map(m=>{
  const c=m.trainingClub===null?null:clubs.get(m.trainingClub);
  if(m.trainingClub!==null&&!c)return invalid();
  const cutoff=c?orderedDailyClubMember(c,page,m.playerId):null;
  return Object.freeze({member:m,cutoff:cutoff?Object.freeze({member:cutoff.member,input:cutoff.input,candidateHash:cutoff.candidateHash,sourceRevision:cutoff.sourceRevision,sourceConfigJson:cutoff.sourceConfigJson}):null});
 });
 const guards=[...new Set([...admission.guards,...[...clubs.values()].flatMap(c=>c.guards)])];
 // Recheck the union, even if the page is empty. This does not replace the
 // final same-batch CAS: a later mutation can still invalidate the proof.
 await db.batch(guards);
 return {page,units:Object.freeze(units),guards};
}
