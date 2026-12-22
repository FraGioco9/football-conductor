import clubModel from '../assets/club-model.js';
import recordsUI from '../assets/club-records.js';
import fixtureUI from '../assets/club-fixtures.js';
// CLUB-01: derive public presentation data without modifying canonical inputs.
import {clubCrestAssets} from './club-crest-assets.mjs';
import {loadWorldCatalog} from './load-world-catalog.mjs';
import {bootstrapClubFirstPaint,clubFirstPaintArguments} from '../assets/club-first-paint.mjs';
function buildClubShell(firstPaintScript){
 const recordsShell=recordsUI.render({selected:{countryId:'IT',clubId:1,base:'/clubs/it/1'}})
  .replace('<section class="club-records"', '<section hidden class="club-records club-first-paint-records"');
 const rosterShell=clubModel.renderRoster('IT-1','en',clubModel.copies.en,null)
  .replace('<section class="club-roster"', '<section hidden class="club-roster club-first-paint-roster"')
  .replaceAll('/clubs/it/1/roster?', '?');
 return '<section id="app-divisions" class="app-view app-world-view" aria-labelledby="club-title">'+
  '<div id="club-page" aria-live="polite">'+
  '<header class="club-header club-first-paint-header" aria-hidden="true"><span class="app-world-club-crest-placeholder club-crest fc-crest-loading"></span><div>'+
  '<h1 id="club-title" class="app-page-title"><span class="sr-only" data-club-title-fallback>Club</span><span class="club-fp-bar club-fp-header-name" aria-hidden="true"></span></h1>'+
  '<p class="club-location"><span class="club-first-paint-flag" aria-hidden="true"></span><span data-club-first-paint-location><span class="club-fp-bar club-fp-header-location" aria-hidden="true"></span></span></p>'+
  '</div></header>'+
  '<nav class="app-competition-tabs club-tabs" aria-label="Club pages">'+
  ['overview','roster','fixtures','records','history'].map(view=>'<a class="app-competition-tab" data-club-first-paint-tab="'+view+'">'+view[0].toUpperCase()+view.slice(1)+'</a>').join('')+
  '</nav>'+
  '<div class="club-overview-layout club-first-paint-overview" aria-hidden="true"><div class="club-overview-main"><section class="app-panel club-identity club-first-paint-panel" aria-busy="true"><h2 data-club-first-paint-title="identity">Club identity</h2><dl class="club-facts"><div><dt data-club-first-paint-label="nameLabel">Name</dt><dd data-club-first-paint-value="nameLabel"><span class="club-fp-bar" style="--club-fp-width:62%" aria-hidden="true"></span></dd></div><div><dt data-club-first-paint-label="country">Country</dt><dd data-club-first-paint-value="country"><span class="club-fp-bar" style="--club-fp-width:52%" aria-hidden="true"></span></dd></div><div><dt data-club-first-paint-label="city">City</dt><dd data-club-first-paint-value="city"><span class="club-fp-bar" style="--club-fp-width:42%" aria-hidden="true"></span></dd></div><div><dt data-club-first-paint-label="abbr">Abbreviation</dt><dd><span class="club-fp-bar club-fp-abbr" aria-hidden="true"></span></dd></div><div><dt data-club-first-paint-label="colorsLabel">Colors</dt><dd><span class="club-colors club-fp-colors" aria-hidden="true"><span class="club-color-value"><span class="club-color club-fp-color-swatch" aria-hidden="true"></span><span class="club-fp-bar club-fp-hex" aria-hidden="true"></span></span><span class="club-color-value"><span class="club-color club-fp-color-swatch" aria-hidden="true"></span><span class="club-fp-bar club-fp-hex" aria-hidden="true"></span></span></span></dd></div><div><dt data-club-first-paint-label="nickname">Nickname</dt><dd><span class="club-fp-bar" style="--club-fp-width:65%"></span></dd></div><div><dt data-club-first-paint-label="stadium">Stadium</dt><dd><span class="club-fp-bar" style="--club-fp-width:84%"></span></dd></div><div class="club-fact-rivalries"><dt data-club-first-paint-label="rivalriesLabel">Rivalries</dt><dd><span class="club-fp-bar" style="--club-fp-width:83%"></span></dd></div><div class="club-fact-description"><dt data-club-first-paint-label="descriptionLabel">Description</dt><dd><span class="club-fp-bar" style="--club-fp-width:90%"></span></dd></div></dl></section></div><aside class="app-panel club-kits club-first-paint-panel"><h2 data-club-first-paint-title="kits">Kits</h2><p data-club-first-paint-label="kitsPending">Kits not yet available</p></aside><section class="app-panel club-competition club-first-paint-panel" aria-busy="true"><h2 data-club-first-paint-title="competitions">Competitions</h2><div class="club-competition-list club-fp-competition" aria-busy="true"><div class="club-competition-layout club-competition-entry"><div class="club-competition-identity"><span class="club-competition-logo club-fp-competition-logo" aria-hidden="true"></span><div class="club-competition-copy"><strong class="club-competition-name"><span class="club-fp-bar club-fp-competition-name" aria-hidden="true"></span></strong><span class="club-competition-tier"><span class="club-fp-bar club-fp-competition-tier" aria-hidden="true"></span></span></div></div><div class="club-competition-summary"><dl class="club-competition-metrics"><div><dt data-club-first-paint-label="statusLabel">Status</dt><dd><span class="club-fp-bar club-fp-competition-position" aria-hidden="true"></span></dd></div></dl><div class="club-competition-next"><span class="club-competition-label" data-club-first-paint-label="nextMatchLabel">Next match</span><div class="club-competition-next-content"><span class="club-fp-bar club-fp-competition-fixture" aria-hidden="true"></span><span class="club-fp-bar club-fp-competition-round" aria-hidden="true"></span></div></div></div></div></div></section><section class="app-panel club-coefficient" data-club-coefficient aria-labelledby="club-coefficient-title"><h2 id="club-coefficient-title">Coefficient</h2><p data-coefficient-status role="status"></p><div class="club-coefficient-scroll" data-club-coefficient-table hidden><table class="club-coefficient-table" aria-labelledby="club-coefficient-title"><thead></thead><tbody></tbody></table></div></section></div>'+
  rosterShell+
  recordsShell+
  '<section class="club-history club-first-paint-panel club-first-paint-other" aria-hidden="true" aria-busy="true" hidden><div class="club-history-table-wrap"><table class="club-history-table" aria-label="History"><colgroup><col class="club-history-col-season"><col class="club-history-col-name"><col class="club-history-col-position"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"><col class="club-history-col-number"></colgroup><thead><tr><th scope="col" class="club-history-season-col" data-club-history-label="season" aria-label="Season">Season</th><th scope="col" class="club-history-name-col" data-club-history-label="competition" aria-label="Competition">Competition</th><th scope="col" class="club-history-position-col" data-club-history-label="result" aria-label="Result">Result</th><th scope="col" class="club-history-number-col" data-club-history-label="played">MP</th><th scope="col" class="club-history-number-col" data-club-history-label="won">W</th><th scope="col" class="club-history-number-col" data-club-history-label="drawn">D</th><th scope="col" class="club-history-number-col" data-club-history-label="lost">L</th><th scope="col" class="club-history-number-col" data-club-history-label="gf">GF</th><th scope="col" class="club-history-number-col" data-club-history-label="ga">GA</th><th scope="col" class="club-history-number-col" data-club-history-label="gd">GD</th><th scope="col" class="club-history-number-col" data-club-history-label="points">Pts</th></tr></thead><tbody><tr class="club-history-season-row club-history-row-loading" aria-hidden="true"><th scope="row" class="club-history-season-value"><span class="club-history-expand club-history-skeleton-label"><span class="club-history-chevron-space" aria-hidden="true"></span><span class="club-fp-bar" aria-hidden="true"></span></span></th><td class="club-history-total-label"><span class="club-history-total-value"><span class="club-fp-bar" aria-hidden="true"></span></span></td><td></td><td class="club-history-skeleton-stat" data-club-history-skeleton="played"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="30" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="won"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="18" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="drawn"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="10" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="lost"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="12" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="gf"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="104" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="ga"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="104" aria-hidden="true"></span></span></td><td class="club-history-skeleton-stat" data-club-history-skeleton="gd"><span class="club-history-stat-value"><span class="club-fp-bar" data-skeleton-sample="+52" aria-hidden="true"></span></span></td><td></td></tr></tbody></table></div></section>'+
  fixtureUI.render().replace('<section class="club-fixtures"', `<section hidden data-labels='${JSON.stringify(fixtureUI.copy).replaceAll("'", "&#39;")}' class="club-fixtures"`)+
  '<script data-fc-club-first-paint>'+firstPaintScript+'</script></div>'+
  '<noscript><p>JavaScript is required to display club pages.</p></noscript></section>';
}

/** Build-time, read-only identity projection for Club Roster/Fixtures/Stats/History.
 * Club Overview retains full translations, biographies and rivalries.
 */
export function projectClubIdentityManifest(manifest){
 if(manifest?.schemaVersion!==1||!Array.isArray(manifest.clubs)||manifest.clubs.length!==320||
    !Array.isArray(manifest.divisions)||manifest.divisions.length!==16||
    !manifest.countryFlags||typeof manifest.countryFlags!=='object'||
    !manifest.clubCrests||typeof manifest.clubCrests!=='object')throw Error('Invalid canonical club source');
 const keys=['countryId','clubId','city','primaryName','fullName','compactName','abbr','divisionId'];
 const seen=new Set();
 const clubs=manifest.clubs.map(club=>{
  const id=club.countryId+'-'+club.clubId;
  if(seen.has(id)||typeof club.countryId!=='string'||!Number.isInteger(club.clubId)||
     !['city','primaryName','fullName','compactName','abbr'].every(k=>typeof club[k]==='string')||
     !(club.divisionId===null||typeof club.divisionId==='string'))throw Error('Invalid club projection '+id);
  seen.add(id);
  return Object.fromEntries(keys.map(k=>[k,club[k]]));
 });
 return {schemaVersion:1,projection:'club-identity-v1',approved:manifest.approved,
  clubCrests:manifest.clubCrests,countryFlags:manifest.countryFlags,
  divisions:manifest.divisions,clubs};
}


/** Generated immutable profile for one Club Overview, excluding sporting state. */
export function projectClubOverviewProfile(manifest,clubKey){
 if(manifest?.schemaVersion!==1||!Array.isArray(manifest.clubs)||manifest.clubs.length!==320||
    !Array.isArray(manifest.rivalries)||typeof clubKey!=='string'||!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(clubKey))
  throw Error('Invalid Club Overview projection source');
 const club=manifest.clubs.find(c=>c.countryId+'-'+c.clubId===clubKey);
 if(!club||!['en','de','es','fr','it'].every(lang=>typeof club.descriptions?.[lang]==='string'))
  throw Error('Missing canonical club profile '+clubKey);
 const rivalries=manifest.rivalries.filter(r=>r.clubAId===clubKey||r.clubBId===clubKey);
 return {schemaVersion:1,projection:'club-overview-v1',clubKey,club,rivalries};
}

export function clubOutputs({template,replacements,clubs,divisions,allocations,countryFlags}){
 const catalog=loadWorldCatalog();
 const rivalries=catalog.rivalries;
 const manifest={schemaVersion:1,approved:allocations.approved,clubCrests:clubCrestAssets().catalog,countryFlags,rivalries,
  divisions:divisions.map(({id,name,tier,countryId,countryName})=>({id,name,tier,countryId,countryName})),
  clubs:[...clubs].sort((a,b)=>a.countryId.localeCompare(b.countryId,'en')||a.clubId-b.clubId).map(c=>{
   const localized=catalog.getDescriptions(c.countryId+'-'+c.clubId);
   if(!localized||['en','de','es','fr','it'].some(lang=>!localized[lang]))throw Error('Missing club translations');
   return {...c,descriptions:localized,divisionId:catalog.getDivisionForClub(c.countryId+'-'+c.clubId)};
  })};
 const firstPaintScript='('+bootstrapClubFirstPaint.toString().replace(/\r\n/g,'\n')+')('+clubFirstPaintArguments(clubModel,fixtureUI,recordsUI).map(value=>JSON.stringify(value)).join(',')+',('+clubModel.rosterTransitionQuery.toString().replace(/\r\n/g,'\n')+'));';
 const staticContent=buildClubShell(firstPaintScript);
 let html=template;
 for(const [token,value] of Object.entries({...replacements,'@@FC_WORLD_SECTION@@':staticContent}))html=html.replaceAll(token,value);
 html=html.replace('class="fc-shell-link is-active" id="app-nav-divisions"','class="fc-shell-link" id="app-nav-divisions"').replace('data-app-view="divisions" aria-current="page"','data-app-view="divisions"');
 html=html.replace('</head>','  <link rel="stylesheet" href="/assets/club-page.css">\n  <script src="/assets/club-fixtures.js" defer></script>\n  <script src="/assets/competition-history.js" defer></script>\n  <script src="/assets/club-records.js" defer></script>\n  <script src="/assets/market-value-format.js" defer></script>\n  <script src="/assets/club-model.js" defer></script>\n  <script src="/assets/club-page.js" defer></script>\n</head>');
 html=html.replace('<title>Competitions — Football Conductor</title>','<title>Club — Football Conductor</title>');
 html=html.replace('<body class="app-body">','<body class="app-body">\n  <a class="skip-link" href="#main-content">Skip to content</a>');
 return [{path:'clubs/_shared/index.html',content:html},
  {path:'clubs/_shared/manifest.json',content:JSON.stringify(manifest,null,2)+'\n'},
  {path:'clubs/_shared/identity.json',content:JSON.stringify(projectClubIdentityManifest(manifest))+'\n'},
  ...manifest.clubs.map(c=>({
   path:'clubs/_profiles/'+c.countryId+'-'+c.clubId+'.json',
   content:JSON.stringify(projectClubOverviewProfile(manifest,c.countryId+'-'+c.clubId))+'\n'
  }))];
}
