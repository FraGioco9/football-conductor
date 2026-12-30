/** Compact per-side event summary for the Matches directory.
 * The caller must supply independently verified frozen evidence (or the protected
 * synthetic Debug simulator output). No current-player lookup or score inference.
 */
export function projectDirectoryEvents(result){
 const identities=new Map((result.playerIdentityVersion==='player-identity-v1'?result.playerIdentities??[]:[])
  .map(p=>[p.playerId,p.name??null]));
 const extended=result.eventModelVersion==='lineup-events-v2';
 const recorded=extended||result.eventModelVersion==='lineup-events-v1';
 const output={};
 for(const side of ['home','away']){
  const team=result[side];
  const identified=team.kind==='real_xi';
  const events=result.events.filter(e=>e.side===side&&(e.type==='goal'||(recorded&&e.type==='red')))
   .map(e=>({type:e.type,minute:e.minute,name:identities.get(e.playerId)??null,playerId:e.playerId,
    ...(e.type==='goal'?{penalty:extended?e.creation==='penalty':null,ownGoal:extended?e.creation==='own_goal':null}:{reason:e.reason})}));
  const goals=events.filter(e=>e.type==='goal').length;
  if((identified&&goals!==result[side+'Goals'])||(!identified&&events.length!==0))
   throw new TypeError('Invalid directory event coverage');
  output[side]={goalsRecorded:identified,redCardsRecorded:identified&&recorded,events};
 }
 return output;
}
