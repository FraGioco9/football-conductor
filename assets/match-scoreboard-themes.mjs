/**
 * #577 Match scoreboard presentation configuration.
 * Edit one competition entry to select its OWN manifest-approved HEX values.
 * Brand colours are never sourced from club kits or match payloads.
 * Logo assets are opt-in: do not add a path until its approved SVG exists.
 */
import {competitionLogoUrl} from './public-image-urls.mjs';
export const scoreboardThemes=Object.freeze({
 'BR-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'BR-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'DE-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'DE-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'ENG-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'ENG-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'ES-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'ES-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'FR-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'FR-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'IT-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'IT-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'NL-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'NL-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'PT-1':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 'PT-2':{surface:'primary',ink:'ivory',accent:'secondary',logoVariant:'compact'},
 // No dedicated approved international palette/logo assets yet.
 'int-1':{surface:'neutral',ink:'ivory',accent:'ivory',logoVariant:null},
 'int-2':{surface:'neutral',ink:'ivory',accent:'ivory',logoVariant:null}
});
const approvedPrimary=Object.freeze({
  "IT-1": "#087047",
  "IT-2": "#006C69",
  "ENG-1": "#A52644",
  "ENG-2": "#762947",
  "ES-1": "#B13927",
  "ES-2": "#8E3C35",
  "DE-1": "#444D59",
  "DE-2": "#64696A",
  "FR-1": "#393F98",
  "FR-2": "#6651A1",
  "PT-1": "#752D81",
  "PT-2": "#895177",
  "NL-1": "#A94C10",
  "NL-2": "#8C5536",
  "BR-1": "#365E26",
  "BR-2": "#626D22"
});
const validHex=/^#[0-9A-F]{6}$/;
const neutral=Object.freeze({backgroundHex:'#243039',foregroundHex:'#F5F1E8',accentHex:'#F5F1E8',logoAsset:null,kind:'neutral'});
const luminance=hex=>{
 const values=[1,3,5].map(i=>Number.parseInt(hex.slice(i,i+2),16)/255)
  .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722;
};
export function contrastRatio(a,b){
 if(!validHex.test(a)||!validHex.test(b))return 0;
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
export function resolveScoreboardTheme(competition){
 if(!competition||typeof competition.id!=='string'||!Object.hasOwn(scoreboardThemes,competition.id))return neutral;
 const choice=scoreboardThemes[competition.id];
 // Each nation exposes a primary, secondary and ivory approved in the manifest.
 // In the absence of an approved palette, use the shared neutral surface only.
 const palette={primary:competition.primaryHex,secondary:competition.secondaryHex,ivory:competition.ivoryHex};
 // Do not trust presentation colours from a remote payload if they differ
 // from the approved, versioned competition brand palette.
 if(competition.primaryHex!==approvedPrimary[competition.id]||
    competition.secondaryHex!=='#243039'||competition.ivoryHex!=='#F5F1E8')return neutral;
 if(!Object.values(palette).every(hex=>typeof hex==='string'&&validHex.test(hex)))return neutral;
 const pick=key=>Object.hasOwn(palette,key)?palette[key]:null;
 const backgroundHex=pick(choice.surface),foregroundHex=pick(choice.ink),accentHex=pick(choice.accent);
 if(!backgroundHex||!foregroundHex||!accentHex||contrastRatio(backgroundHex,foregroundHex)<4.5)return neutral;
 // The logo must match one of the two published, integrity-verified SVGs
 // for this exact division. Configured compact by default for small scoreboards.
 const url=choice.logoVariant==='compact'||choice.logoVariant==='primary'
  ?competitionLogoUrl(competition.id,choice.logoVariant):null;
 const logoAsset=url?url.slice(1):null;
 return {backgroundHex,foregroundHex,accentHex,logoAsset,kind:'competition'};
}

/**
 * Parser-time branding from the same approved primary palette used by the
 * hydrated scoreboard. Only known domestic IDs receive competition colours.
 * International competitions remain neutral until branding is approved.
 */
export function resolveFirstPaintMatchTheme(competitionId){
 if(typeof competitionId!=='string'||!Object.hasOwn(approvedPrimary,competitionId))return null;
 const hydrated=resolveScoreboardTheme({id:competitionId,
  primaryHex:approvedPrimary[competitionId],secondaryHex:'#243039',ivoryHex:'#F5F1E8'});
 return hydrated.kind==='competition'?Object.freeze({
  backgroundHex:hydrated.backgroundHex,foregroundHex:hydrated.foregroundHex,
  accentHex:hydrated.accentHex}):null;
}

/** V7.2 Broadcast Elite — approved #956 gallery palette, not the legacy
 * match header nor club-kit colours. Both variants are canonical public SVGs. */
export const broadcastElitePalette=Object.freeze({
 "int-1": Object.freeze({
  "light": "#805A15",
  "dark": "#E5B94F"
 }),
 "int-2": Object.freeze({
  "light": "#235D83",
  "dark": "#78C1E8"
 }),
 "IT-1": Object.freeze({
  "light": "#087047",
  "dark": "#54D19A"
 }),
 "IT-2": Object.freeze({
  "light": "#006C69",
  "dark": "#55C9C4"
 }),
 "ENG-1": Object.freeze({
  "light": "#A52644",
  "dark": "#F18BA8"
 }),
 "ENG-2": Object.freeze({
  "light": "#762947",
  "dark": "#D79AB5"
 }),
 "ES-1": Object.freeze({
  "light": "#B13927",
  "dark": "#FF927D"
 }),
 "ES-2": Object.freeze({
  "light": "#8E3C35",
  "dark": "#E5A099"
 }),
 "DE-1": Object.freeze({
  "light": "#444D59",
  "dark": "#B5C0CD"
 }),
 "DE-2": Object.freeze({
  "light": "#64696A",
  "dark": "#C3C7C4"
 }),
 "FR-1": Object.freeze({
  "light": "#393F98",
  "dark": "#A0A9FC"
 }),
 "FR-2": Object.freeze({
  "light": "#6651A1",
  "dark": "#C0ACF3"
 }),
 "PT-1": Object.freeze({
  "light": "#752D81",
  "dark": "#D999E4"
 }),
 "PT-2": Object.freeze({
  "light": "#895177",
  "dark": "#DDB1D0"
 }),
 "NL-1": Object.freeze({
  "light": "#A94C10",
  "dark": "#FFAE64"
 }),
 "NL-2": Object.freeze({
  "light": "#8C5536",
  "dark": "#D9AF85"
 }),
 "BR-1": Object.freeze({
  "light": "#365E26",
  "dark": "#94D278"
 }),
 "BR-2": Object.freeze({
  "light": "#626D22",
  "dark": "#BDCE67"
 })
});
export function resolveBroadcastEliteTheme(competitionId,mode='dark'){
 const palette=typeof competitionId==='string'&&Object.hasOwn(broadcastElitePalette,competitionId)?broadcastElitePalette[competitionId]:null;
 const light=mode==='light';
 const logo=palette?competitionLogoUrl(competitionId,'compact',light?'light':'dark'):null;
 return {kind:palette?'competition':'neutral',lightBrand:palette?.light??'#243039',darkBrand:palette?.dark??'#F5F1E8',
  logoAsset:logo?logo.slice(1):null};
}
const validPair=pair=>Number.isSafeInteger(pair?.home)&&pair.home>=0&&Number.isSafeInteger(pair?.away)&&pair.away>=0;
export function broadcastEliteState(match,{debug=false}={}){
 const trusted=match?.schemaVersion===1&&(debug?
  match.providerId==='debug-match-dataset-v1'&&match.provenance?.kind==='fictional'&&match.provenance.sourceRef==='debug-match-dataset-v1'&&match.provenance.approved===false:
  match.providerId==='authoritative-world'&&match.provenance?.kind==='authoritative');
 const empty={status:'UNAVAILABLE',score:null,pen:null,agg:null};
 if(!trusted)return empty;
 const result=match.result,complete=match.status==='completed';
 if(complete){
  if(!validPair({home:result?.homeGoals,away:result?.awayGoals}))return empty;
  const receipt=debug||/^[a-f0-9]{64}$/.test(match.provenance?.receiptHash||'');
  const extra=receipt&&validPair(result.extraTime)&&validPair(result.regulation)&&
   result.homeGoals===result.regulation.home+result.extraTime.home&&result.awayGoals===result.regulation.away+result.extraTime.away;
  const penalties=extra&&result.resolution==='penalties'&&validPair(result.penalties)&&result.penalties.home!==result.penalties.away;
  return {status:penalties?'FT · PEN':extra&&result.resolution==='extra-time'?'AET':'FT',
   score:[result.homeGoals,result.awayGoals],pen:penalties?[result.penalties.home,result.penalties.away]:null,
   agg:debug&&validPair(result.aggregate)?[result.aggregate.home,result.aggregate.away]:null};
 }
 // No live minute, score or events are inferred from the current status.
 const statuses={awaiting_participants:'TBD',scheduled:'SCHEDULED',in_progress:'IN PROGRESS',postponed:'POSTPONED',cancelled:'CANCELLED'};
 let status=Object.hasOwn(statuses,match.status)?statuses[match.status]:'UNAVAILABLE';
 if(match.status==='scheduled'&&typeof match.kickoff==='string'){
  const time=/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(match.kickoff);
  if(time&&Number.isFinite(Date.parse(match.kickoff)))status=time[1]+':'+time[2];
 }
 return {...empty,status};
}

/** A recorded zero is distinct from absent red-card evidence. */
export function broadcastEliteDismissals(match,stats,side){
 if(!['home','away'].includes(side)||match?.providerId!=='authoritative-world'||match.provenance?.kind!=='authoritative'||
    match.status!=='completed'||!/^[a-f0-9]{64}$/.test(match.provenance.receiptHash||'')||
    stats?.schemaVersion!==1||stats.providerId!=='authoritative-world'||stats.provenance?.kind!=='authoritative'||
    stats.matchId!==match.matchId||stats.season!==match.season||stats.competitionId!==match.competitionId||
    stats.status!=='completed'||stats.provenance.receiptHash!==match.provenance.receiptHash)return null;
 const team=stats.statistics?.[side],players=team?.players;
 if(team?.kind!=='real_xi'||!Array.isArray(players)||players.length<11||players.length>17||
    players.some(p=>!Number.isSafeInteger(p?.playerId)||p.playerId<1||typeof p.started!=='boolean'||![0,1].includes(p.redCards))||
    new Set(players.map(p=>p.playerId)).size!==players.length||players.filter(p=>p.started).length!==11)return null;
 const count=players.reduce((sum,p)=>sum+p.redCards,0);
 return count<=5?count:null;
}
