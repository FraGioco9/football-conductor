// Fail closed on malformed or duplicate match IDs rather than rendering broken links.
const directoryPhases=new Set(['league','playout','promotionPlayoffs','playoffs','quarterfinals','semifinals','final']);
const validScore=value=>Number.isSafeInteger(value)&&value>=0;
function validEventSummary(summary,result){
 if(summary==null)return true; // Older read-only consumers may still supply a score-only response.
 if(!result||typeof summary!=='object')return false;
 for(const side of ['home','away']){
  const data=summary[side];
  if(!data||typeof data.goalsRecorded!=='boolean'||typeof data.redCardsRecorded!=='boolean'||!Array.isArray(data.events))return false;
  let previous=0,goals=0;
  for(const event of data.events){
   if(!event||!['goal','red'].includes(event.type)||!Number.isInteger(event.minute)||
    event.minute<1||event.minute>(result.extraTime?120:90)||event.minute<previous||
    (event.name!==null&&(typeof event.name!=='string'||!event.name.trim()))||
    (event.playerId!=null&&(!Number.isSafeInteger(event.playerId)||event.playerId<=0)))return false;
   previous=event.minute;
   if(event.type==='goal'){
    if(!data.goalsRecorded||![true,false,null].includes(event.penalty)||
       (event.ownGoal!==undefined&&![true,false,null].includes(event.ownGoal))||
       (event.penalty===true&&event.ownGoal===true))return false;
    goals++;
   }else if(!data.redCardsRecorded||!['direct','second_yellow'].includes(event.reason))return false;
  }
  if(data.goalsRecorded&&goals!==result[side+'Goals'])return false;
 }
 return true;
}
function validFixture(f,{teams,competitionIds}){
 if(!f||typeof f!=='object'||typeof f.matchId!=='string'||!/^[1-9]\d*$/.test(f.matchId)||
    !Number.isSafeInteger(Number(f.matchId))||!competitionIds.has(f.competitionId)||
    !directoryPhases.has(f.phaseId)||!['completed','scheduled','awaiting_participants'].includes(f.status)||
    (f.homeClubId!=null&&!teams.has(f.homeClubId))||(f.awayClubId!=null&&!teams.has(f.awayClubId))||
    (f.venue!=null&&typeof f.venue!=='string')||
    (f.neutral!=null&&typeof f.neutral!=='boolean'))return false;
 if(f.phaseId==='league'){
  const max=f.competitionId.startsWith('int-')?6:30;
  if(!Number.isInteger(f.round)||f.round<1||f.round>max||!teams.has(f.homeClubId)||!teams.has(f.awayClubId)||
     f.leg!=null)return false;
 }else if(!Number.isInteger(f.leg)||f.leg<1||f.leg>2)return false;
 const completed=f.result!=null;
 if(completed!==(f.status==='completed')||
    (f.status==='scheduled'&&(!f.homeClubId||!f.awayClubId)))return false;
 if(completed){
  const r=f.result;
  if(typeof r!=='object'||!validScore(r.homeGoals)||!validScore(r.awayGoals)||
     (r.penalties!=null&&(!validScore(r.penalties.home)||!validScore(r.penalties.away))))return false;
 }
 return validEventSummary(f.eventSummary,f.result);
}
function validPayload(data,s,known){
 if(!data||data.schemaVersion!==1||data.providerId!=='authoritative-world'||
    !['published','partial','unpublished','unavailable'].includes(data.publication)||
    data.selectedSeason!==s.season||data.day!==s.day||!Array.isArray(data.fixtures))return false;
 const ids=new Set();
 for(const f of data.fixtures){
  if(!validFixture(f,known)||ids.has(f.matchId))return false;
  ids.add(f.matchId);
 }
 return true;
}
// The checks need the published clubs (a Map by id) and competition ids (a Set).
export function directoryValidation(known){
 return {
  validDirectoryFixture:f=>validFixture(f,known),
  validDirectoryPayload:(data,s)=>validPayload(data,s,known)
 };
}
