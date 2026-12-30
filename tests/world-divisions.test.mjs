import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
import {loadSeasonOnePreview} from '../tools/load-season-one-preview.mjs';
import {runInNewContext} from 'node:vm';
import routeRegistry from '../assets/routes-registry.js';
import ruleEngine from '../assets/competition-rules.js';
import model from "../assets/competition-model.js";
import { publicRequestFile } from "../tools/publication-guard.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const divisions=JSON.parse(read("data/divisions.json"));
const countries=[...new Map(divisions.map(d=>[d.countryId,{id:d.countryId,name:{en:d.countryName},flagAsset:"assets/flags/"+(d.countryId==="ENG"?"gb-eng":d.countryId.toLowerCase())+".svg"}])).values()];
const allocation=loadSeasonOnePreview();
const clubs=JSON.parse(read("data/clubs.json"));
const manifest=JSON.parse(read("competitions/_shared/manifest.json"));
const shared=read("competitions/_shared/index.html");
const index=read("competitions/index.html");
const routes=divisions.map(d=>({division:d,file:"competitions/"+d.id.toLowerCase()+"/index.html"}));
const cols=["standingsPosition","standingsClub","standingsPlayed","standingsWon",
 "standingsDrawn","standingsLost","standingsFor","standingsAgainst","standingsDifference",
 "standingsPoints","standingsForm"];
const views=model.views.map(view=>view.id);

test("COMPETITIONS-06 keeps the index and renders approved SVG at first paint",()=>{
 assert.equal(countries.length,8);
 assert.equal(divisions.length,16);
 assert.equal((index.match(/class="app-division-card" href="\/competitions\/(?:it|eng|es|de|fr|pt|nl|br)-[12]\/standings/g)||[]).length,16);
 assert.ok(index.includes('data-app-i18n="navCompetitions">Competitions'));
 assert.ok(index.includes("<title>Competitions — Football Conductor</title>"));
 assert.ok(!index.includes("world/competitions/"));
 assert.ok(!existsSync(new URL("../app/world/divisions/index.html",import.meta.url)));
 assert.ok(!existsSync(new URL("../app/world/competitions/index.html",import.meta.url)));
 for(const c of countries)assert.ok(index.includes('id="world-country-'+c.id.toLowerCase()+'"'));
 for(const {division} of routes){
  assert.ok(index.includes('href="/competitions/'+division.id.toLowerCase()+'/standings?season=1"'),division.id);
  assert.ok(index.includes('href="/competitions/'+division.id.toLowerCase()+'/standings?season=1">'),division.id);
 }
 assert.equal((index.match(/data-division-variant="compact"/g)||[]).length,18);
 assert.equal((index.match(/class="fc-logo-light"/g)||[]).length,18);
 assert.equal((index.match(/class="fc-logo-dark"/g)||[]).length,18);
 assert.equal((index.match(/shadowrootmode="open"/g)||[]).length,18);
 for(const division of manifest.divisions)assert.equal(division.visualAsset,undefined);

});

test("COMPETITIONS-06 generates 16 complete routes with inline Compact logos",()=>{
 const common=["dashboard/index.html","calendar/index.html",
  "settings/index.html","competitions/index.html",
  "competitions/_shared/index.html"];
 for(const file of [...common,...routes.map(r=>r.file)]){
  const html=read(file),base=new URL("../"+file,import.meta.url);
  for(const [,href] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
   if(href.startsWith("#")||href.startsWith("data:"))continue;
   assert.doesNotMatch(href,/^https?:/);
   const pathname = new URL(href, "https://fa.invalid/"+file).pathname;
   const localPath = new URL("../"+publicRequestFile(pathname),import.meta.url);
   assert.ok(existsSync(fileURLToPath(localPath)),file+" -> "+href);
  }
 }
 for(const {division,file} of routes){
  const html=read(file);
  assert.equal((html.match(/shadowrootmode="open"/g)||[]).length,1,file);
  assert.ok(html.includes('<meta name="fc-division" content="'+division.id+'">'),file);
  assert.ok(html.includes('<title>'+division.name.replaceAll("&","&amp;")+' — Football Conductor</title>'),file);
  assert.ok(html.includes('src="/assets/competition-page.js" defer'),file);
  assert.ok(html.includes('data-division-variant="compact"'),file);
  assert.ok(html.includes('class="app-world-standing-table"'),file);
  assert.ok(html.includes('class="fc-career-shell"'),file);
  assert.ok(!existsSync(new URL("../app/world/divisions/"+division.id.toLowerCase()+"/index.html",import.meta.url)));
 }
});

test("COMPETITIONS-06 shared manifest exactly reflects the canonical provisional data",()=>{
 assert.equal(manifest.schemaVersion,2);
  assert.equal(manifest.competitions.length,18);
 assert.equal(manifest.approved,false);
 assert.equal(allocation.approved,false);
 assert.equal(manifest.divisions.length,16);
 const seen=new Set();
 const manifestById=new Map(manifest.divisions.map(d=>[d.id,d]));
 const allocationById=new Map(allocation.allocations.map(d=>[d.divisionId,d]));
 assert.equal(manifestById.size,16);
 assert.equal(allocationById.size,16);
 for(let i=0;i<divisions.length;i++){
  const d=divisions[i],m=manifestById.get(d.id),source=allocationById.get(d.id);
  const country=countries.find(c=>c.id===d.countryId);
  assert.ok(country);assert.equal(m.id,d.id);
  assert.equal(m.name,d.name);assert.equal(m.tier,d.tier);
  assert.equal(m.capacity,d.capacity);assert.equal(m.countryId,d.countryId);
  assert.equal(m.countryName,country.name.en);assert.equal(m.flagAsset,country.flagAsset);
  assert.equal(source.divisionId,d.id);
  assert.equal(m.clubs.length,16);
  assert.deepEqual(m.clubs.map(c=>c.clubId),source.clubIds);
  for(const record of m.clubs){
   const club=clubs.find(c=>c.countryId===record.countryId&&c.clubId===record.clubId);
   const key=record.countryId+"-"+record.clubId;
   assert.ok(club,key);
   assert.deepEqual(record,{countryId:club.countryId,clubId:club.clubId,abbr:club.abbr,fullName:club.fullName,primaryName:club.primaryName,compactName:club.compactName,stadiumName:club.stadiumName});
   assert.ok(!seen.has(key),"duplicate "+key);
   seen.add(key);
  }
 }
 assert.equal(seen.size,256);
  for(const club of clubs)
    assert.equal(seen.has(club.countryId+"-"+club.clubId),club.clubId<=32,"asset-only club must not appear in standings");
});

test("COMPETITIONS-06 shares one full shell, 11 standings columns and eight tabs",()=>{
 for(const html of [index,shared]){
  assert.match(html,/<\/header>\s*<div class="fc-shell-content-scroll">\s*<main class="app-main"/);
  assert.match(html,/<\/main>\s*<footer class="app-footer">[^]*?<\/footer>\s*<\/div>\s*<\/div>/);
 }
 assert.ok(shared.includes('<main class="app-main" id="main-content" tabindex="-1">'));
 assert.ok(shared.includes('id="app-nav-divisions"'));
 assert.ok(shared.includes('id="app-search-dialog"'));
 assert.ok(shared.includes('id="division-detail-name">Competition</span>'));
 for(const id of ["app-competition-badge","app-competition-flag","app-competition-country",
  "app-competition-tier","app-competition-capacity","app-competition-level","app-standings-body",
  "app-standings-caption"]){
  assert.ok(shared.includes('id="'+id+'"'),id);
 }
 assert.ok(shared.includes('data-nav01="0">World'));
 assert.ok(shared.includes('class="app-competition-header"'));
 assert.ok(shared.includes('class="app-competition-logo-placeholder app-competition-logo-placeholder-large"'));
 assert.ok(shared.includes('class="app-competition-return app-link app-link-secondary" href="/competitions" data-app-i18n="allDivisions"'));
 assert.equal((shared.match(/<table class="app-world-standing-table">([\s\S]*?)<\/table>/)?.[1].match(/<th scope="col"/g)||[]).length,11);
 for(const key of cols)assert.ok(shared.includes('data-app-i18n="'+key+'"'),key);
 assert.equal((shared.match(/<tr data-world-club="/g)||[]).length,0);
 assert.equal((shared.match(/role="tab"/g)||[]).length,8);
 assert.equal((shared.match(/role="tabpanel"/g)||[]).length,8);
 assert.equal((shared.match(/role="tab"[^>]*aria-selected="true"/g)||[]).length,1);
 assert.equal((shared.match(/role="tab"[^>]*aria-selected="false"/g)||[]).length,7);
 for(const slug of views){
  assert.ok(shared.includes('id="competition-tab-'+slug+'"'));
  assert.ok(shared.includes('aria-controls="competition-panel-'+slug+'"'));
  assert.ok(shared.includes('id="competition-panel-'+slug+'"'));
 }
 for(const old of ["clubs","players"])assert.ok(!shared.includes('id="competition-tab-'+old+'"'));
 assert.ok(!shared.includes('app-world-standings-heading'));
 assert.ok(!shared.includes('app-world-standings-note'));
 assert.ok(!shared.includes('app-world-standings-count'));
 assert.ok(!shared.includes('20 / 20'));
});

test("COMPETITIONS-06 common runtime preserves localization, data safety and controls",()=>{
 const app=read("assets/app.js"),code=read("assets/competition-tabs.js");
 const renderer=read("assets/competition-page.js"),css=read("assets/app.css");
 for(const lang of ["en","de","es","fr","it"])assert.ok(app.includes("    "+lang+": {"));
 assert.equal((app.match(/navCompetitions:/g)||[]).length,5);
 for(const key of ["standingsForm","standingsTable","competitionViews","standingsFilledCaption",
  "standingsDemoWinLetter","standingsDemoDrawLetter","standingsDemoLossLetter",
  "standingsDemoFormWin","standingsDemoFormDraw","standingsDemoFormLoss",
  "standingsDemoFormWinLatest","standingsDemoFormDrawLatest","standingsDemoFormLossLatest",
  "standingsTooltipRound","standingsTooltipHome","standingsTooltipAway"]){
  assert.equal((app.match(new RegExp("\\b"+key+":","g"))||[]).length,5,key);
 }
 assert.ok(shared.includes('id="app-standings-caption" data-app-i18n="standingsCaption"'));
 assert.ok(!renderer.includes('routeId === "IT-1"'));
 assert.ok(!renderer.includes("it1Demo"));
 assert.ok(!renderer.includes("__fcFixtureHooks"));
 assert.ok(renderer.includes("tbody.replaceChildren(...division.clubs.map(club => createStandingsRow(club)))"));
 assert.ok(!shared.includes('app-standings-demo'));
 assert.ok(!read("tools/generate-app-pages.mjs").includes("app-standings-demo"));
 for(const text of [shared,read("tools/generate-app-pages.mjs"),app,renderer,css]){
  assert.ok(!/DEMO [—·]|DÉMO [—·]|Illustrative score|Not a real match|app-world-demo-note|standingsDemoNotice|standingsTooltipDisclaimer/.test(text),"no visible demo markers");
 }
 assert.ok(css.includes(".app-world-form-strip{display:inline-flex;align-items:center;justify-content:center;gap:5px;"));
 assert.ok(css.includes(".app-world-form-dot{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;padding:0;border:0;border-radius:3px;"));
 assert.ok(css.includes(".app-world-form-last{outline:2px solid var(--focus);outline-offset:1px}"));
 assert.ok(css.includes(".app-world-form-tooltip{--app-form-tooltip-width:clamp(240px,80vw,350px);position:fixed;z-index:80;box-sizing:border-box;display:flex;flex-direction:column;"));
 assert.ok(css.includes("--app-form-tooltip-width:clamp(240px,80vw,350px);"));
 assert.ok(css.includes("box-sizing:border-box;display:flex;flex-direction:column;"));
 assert.ok(css.includes("min-height:clamp(100px,29vw,114px);height:auto;max-height:min(60vh,260px);aspect-ratio:auto"));
 assert.ok(css.includes("overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain"));
 assert.ok(css.includes("pointer-events:none;padding:clamp(9px,3vw,13.5px) clamp(10px,3.4vw,15.8px);border:1px solid #537369"));
 assert.ok(css.includes("font-size:clamp(10px,2.8vw,12.5px);"));
 assert.ok(css.includes(".app-world-form-tooltip-score{font-size:clamp(15px,4.5vw,20.3px);"));
 // Width follows the viewport while height adapts to content and remains bounded.
 const responsiveTooltipWidth=viewport=>Math.max(240,Math.min(0.8*viewport,350));
 for(const [viewport,expectedWidth] of [[1280,350],[390,312],[320,256]]){
  const width=responsiveTooltipWidth(viewport);
  assert.equal(width,expectedWidth);
  assert.ok(width<=viewport-16);
  assert.ok(width>=240);
 }
 assert.ok(css.includes(".app-world-form-tooltip[hidden]{display:none}"));
 assert.ok(css.includes(".app-world-form-tooltip.is-closing{animation:app-world-tooltip-out 130ms ease-in both}"));
 assert.ok(css.includes("@keyframes app-world-tooltip-in{from{opacity:0;transform:translateY(6px) scale(.97)}"));
 assert.ok(css.includes("@keyframes app-world-tooltip-out{from{opacity:1;transform:translateY(0) scale(1)}"));
 assert.ok(css.includes("@media(prefers-reduced-motion:reduce){.app-world-form-tooltip,.app-world-form-tooltip.is-closing{animation:none!important}"));
 assert.ok(css.includes(".app-world-form-tooltip-team{min-width:0;overflow-wrap:anywhere;white-space:normal;"));
 assert.ok(renderer.includes('tooltip.setAttribute("role","tooltip")'));
 assert.ok(renderer.includes('document.body.appendChild(tooltip)'));
 assert.ok(renderer.includes('active.setAttribute("aria-describedby",tooltip.id)'));
 assert.ok(renderer.includes('attachFormTooltips(clubs)'));
 assert.ok(renderer.includes('if (event.key === "Escape" && active)'));
 assert.ok(renderer.includes('isLatest ? " app-world-form-last" : ""'));
 assert.ok(renderer.includes("for (let i = form.length - 1; i >= 0; i--)"));
 assert.ok(read("assets/competition-model.js").includes("data.approved!==false"));
 assert.ok(read("assets/competition-model.js").includes("clubs.size!==participantCount"));
 assert.ok(renderer.includes('document.createElement("tr")'));
 assert.ok(!renderer.includes("name.textContent = club.fullName"));
 assert.ok(renderer.includes("name.textContent = club.primaryName || club.abbr"));
 assert.ok(renderer.includes('createCrestHost(tr.dataset.worldClub)'));
 assert.ok(renderer.includes('crest.setAttribute("aria-hidden","true")'));
 assert.ok(renderer.includes("const coldSourceUrl=document.currentScript?.src"));
 assert.ok(renderer.includes("start().catch(()=>{if(pageActive()){fail();publishSeasonReadState('unavailable');}})"));
 assert.ok(code.includes("tabs.length!==views.length"));
 for(const key of ["ArrowRight","ArrowLeft","Home","End"])assert.ok(code.includes('"'+key+'"'));
 assert.ok(css.includes(".app-world-standing-scroll{max-width:100%;overflow-x:auto"));
 assert.ok(css.includes(".app-world-standing-table tr>*:first-child{position:sticky"));
 assert.ok(css.includes(".app-world-standing-table tr>*:nth-child(2){position:sticky"));
 assert.ok(css.includes(".app-competition-panel[hidden]{display:none}"));
 assert.ok(css.includes(".app-world-flag-frame{display:inline-flex;align-items:center;justify-content:center;width:var(--fc-flag-width);height:var(--fc-flag-height);flex:none}"));
 assert.ok(css.includes(".app-world-flag{display:block;width:100%;height:100%;flex:none;object-fit:contain;border:0;border-radius:0;clip-path:none}"));
 assert.ok(read("assets/flags/SOURCE.md").includes("lipis/flag-icons"));
 assert.ok(read("assets/flags/SOURCE.md").includes("MIT license"));
});

test("COMPETITIONS-06 keyboard and click controls preserve eight-tab routing",()=>{
 const code=read("assets/competition-tabs.js");
 assert.ok(code.includes('const views=model.views.map(view=>view.id)'));
 assert.ok(code.includes('tabs.forEach((tab,index)=>'));
 assert.ok(code.includes('on(tab,"click",()=>set({view:views[index]}))'));
 assert.ok(code.includes('on(tab,"keydown",event=>'));
 for(const key of ["ArrowRight","ArrowLeft","Home","End"])
  assert.ok(code.includes('event.key==="'+key+'"'),key);
 assert.ok(code.includes('event.preventDefault();set({view:views[next]},{focus:true})'));
 assert.ok(code.includes('panels[i].hidden=!active;'),'static panels survive pending world redirects');
});

test("COMPETITIONS-06 loader parses as JavaScript and its route cannot bypass validation",async()=>{
 const {Script}=await import("node:vm");
 const runtime=read("assets/competition-page.js");
 assert.doesNotThrow(()=>new Script(runtime,{filename:"competition-page.js"}));
 assert.ok(runtime.includes('routeId.toLowerCase()'));
 assert.ok(runtime.includes("model.validManifest(manifest)"));
 assert.ok(read("assets/competition-model.js").includes("clubs.size!==participantCount"));
 assert.ok(runtime.includes("start().catch(()=>{if(pageActive()){fail();publishSeasonReadState('unavailable');}})"));
});


test("COMPETITIONS-08 removes all provisional standings filters and highlights points",()=>{
 const page=read("competitions/_shared/index.html");
 const css=read("assets/app.css"),app=read("assets/app.js"),tabs=read("assets/competition-tabs.js");
 const generator=read("tools/generate-app-pages.mjs");
 for(const text of ["app-standing-filters","app-standing-filter-status","No match data for the selected filters",
  "data-standing-filter=","standing-filter-options"]){
  assert.ok(!page.includes(text),text);
  assert.ok(!generator.includes(text),text);
  assert.ok(!css.includes(text),text);
  assert.ok(!tabs.includes(text),text);
 }
 for(const key of ["standingFilters","standingFilterLeg","standingFilterVenue",
 "standingFilterForm","standingFilterAll","standingFilterFirst","standingFilterSecond",
 "standingFilterHome","standingFilterAway","standingFilterLast5","standingFilterLast10","standingFilterUnavailable"]){
  assert.ok(!app.includes(key+":"),key);
 }
 assert.ok(page.includes('data-app-i18n="standingsPoints">Pts</th>'));
 assert.ok(css.includes(".app-world-standing-table tr>*:is(:nth-child(10),.coefficient-active){background:#26473e"));
 assert.ok(css.includes('html[data-theme="light"] .app-world-standing-table tr>*:is(:nth-child(10),.coefficient-active){background:#D4EBDD'));
 assert.ok(css.includes('.app-world-standing-table tbody tr:nth-child(even)>*:not(:is(:nth-child(10),.coefficient-active))'));
 assert.equal((page.match(/role="tab"/g)||[]).length,8);
 assert.equal((page.match(/<table class="app-world-standing-table">([\s\S]*?)<\/table>/)?.[1].match(/<th scope="col"/g)||[]).length,11);
});

test("STANDINGS-LOGO-01 keeps one shared, responsive crest placeholder per club",()=>{
 const css=read("assets/app.css"),renderer=read("assets/competition-page.js");
 const generator=read("tools/generate-app-pages.mjs");
 const page=read("competitions/_shared/index.html");
 assert.ok(css.includes(".app-world-club-crest-placeholder{display:grid;place-items:center"));
 assert.ok(css.includes(".app-world-club-crest-placeholder::before{content:\"\";"));
 assert.ok(css.includes("@media(max-width:360px){.app-world-standing-table"));
 assert.ok(css.includes(".app-world-standing-table tr>*:first-child{position:sticky"));
 assert.ok(css.includes(".app-world-standing-table tr>*:nth-child(2){position:sticky"));
 assert.ok(renderer.includes('createCrestHost(tr.dataset.worldClub)'));
 assert.ok(renderer.includes('crest.setAttribute("aria-hidden","true")'));
 assert.ok(renderer.includes("name.textContent = club.primaryName || club.abbr"));
 assert.ok(!renderer.includes("name.textContent = club.fullName"));
 assert.ok(read("assets/competition-page.js").includes('createCrestHost(tr.dataset.worldClub)'));
 // History preview skeletons legitimately reserve crest placeholders, but
 // the neutral Standings table must not invent club identities or crests.
 const neutralStandings=page.split('<tbody id="app-standings-body">')[1]?.split('</tbody>')[0];
 assert.ok(neutralStandings!==undefined);
 assert.ok(!neutralStandings.includes('app-world-club-crest-placeholder'));
 assert.equal((neutralStandings.match(/<tr data-world-club=/g)||[]).length,0);
 for(const {division,file} of routes){
  const html=read(file);
  assert.ok(html.includes('data-division-variant="compact"'),division.id);
  assert.equal((html.match(/<tr data-world-club=/g)||[]).length,0,division.id+' waits for canonical data');
  const pendingBody=html.match(/<tbody id="app-standings-body">([\s\S]*?)<\/tbody>/)?.[1];
  assert.ok(pendingBody!==undefined&&!pendingBody.trim(),division.id+' empty real-data body before hydration');
 }
});

test("STANDINGS-RESPONSIVE-02 keeps roomy rows, larger crests and narrow sticky columns",()=>{
 const css=read("assets/app.css");
 assert.ok(css.includes(".app-world-standing-table{width:100%;min-width:766px;table-layout:fixed;"));
 assert.ok(css.includes(".app-world-standings{width:100%;max-width:100%;"));
  assert.ok(css.includes(".app-world-standing-table tr>*:nth-child(n+3):nth-child(-n+10){width:55px;min-width:55px;max-width:55px}"));
  assert.ok(css.includes(".app-world-standing-table tr>*:last-child{width:140px;min-width:140px;max-width:140px}"));
  assert.ok(css.includes(".app-world-standing-table{min-width:696px}"));
  assert.ok(css.includes(".app-world-standing-table tr>*:nth-child(n+3):nth-child(-n+10){width:50px;min-width:50px;max-width:50px}"));
  assert.ok(css.includes(".app-world-standing-table{min-width:686px}"));
  assert.ok(css.includes(".app-world-standing-table tbody tr>*{height:68px"));
 assert.ok(css.includes(".app-world-standing-table tbody tr>*{height:64px}"));
 assert.ok(!css.includes(".app-world-stat-positive"));
 assert.ok(!css.includes(".app-world-stat-negative"));
 assert.ok(!read("assets/competition-page.js").includes("app-world-stat-positive"));
 assert.ok(!read("assets/competition-page.js").includes("app-world-stat-negative"));
 assert.ok(css.includes(".app-world-standing-table thead th{height:36px"));
 assert.ok(css.includes("tr>*:first-child{position:sticky;left:0;z-index:2;width:38px;min-width:38px;max-width:38px"));
 assert.ok(css.includes("tr>*:nth-child(2){position:sticky;left:38px;z-index:2;width:auto;min-width:148px"));
 assert.ok(css.includes("tr>*:first-child{width:30px;min-width:30px;max-width:30px}"));
 assert.ok(css.includes("tr>*:nth-child(2){left:30px;min-width:126px}"));
 assert.ok(css.includes("@media(max-width:360px){.app-world-standing-table{min-width:686px}.app-world-standing-table tr>*:nth-child(2){min-width:116px}"));
 assert.ok(css.includes("flex:0 0 48px;width:48px;height:48px"));
 assert.ok(css.includes("flex-basis:40px;width:40px;height:40px"));
 assert.equal(manifest.divisions.flatMap(d=>d.clubs).length,256);
});

test("COMPETITIONS-08 uses approved canonical primary names for all 256 participants",()=>{
 const byId=new Map(clubs.map(c=>[c.countryId+":"+c.clubId,c]));
 for(const division of manifest.divisions)for(const club of division.clubs){
  const source=byId.get(club.countryId+":"+club.clubId);
  assert.ok(source);
  assert.equal(club.primaryName,source.primaryName);
  assert.equal(club.fullName,source.fullName);
  assert.equal(club.abbr,source.abbr);
 }
 assert.equal(manifest.divisions.flatMap(d=>d.clubs).length,256);
});

test("COMPETITIONS-ROUTE-02 uses the same inline flag markup on detail routes",()=>{
 const shared=read("competitions/_shared/index.html"),loader=read("assets/competition-page.js");
 const generator=read("tools/generate-app-pages.mjs");
 assert.ok(shared.includes('class="app-world-flag" id="app-competition-flag" aria-hidden="true" focusable="false" width="25" height="20"'));
 assert.ok(shared.includes('class="app-world-flag-frame" aria-hidden="true"'));
 assert.ok(!shared.includes('id="app-competition-flag" alt="" src='));
 assert.ok(loader.includes('flag.tagName.toLowerCase() !== "svg"'));
 assert.ok(generator.includes("inlineCountryFlag(c)"));
});

test("COMPETITION-TABS-UNIFORM-01: all eight tabs have identical widths in five languages",()=>{
 const css=read("assets/app.css"),app=read("assets/app.js"),theme=read("assets/landing.css");
 assert.ok(theme.includes("--fc-tab-width-regular:112px;"));
 assert.ok(css.includes(".app-competition-tab{flex:0 0 var(--fc-tab-width-regular);box-sizing:border-box;width:var(--fc-tab-width-regular);min-width:var(--fc-tab-width-regular);max-width:var(--fc-tab-width-regular);"));
 assert.ok(css.includes("overflow:hidden;text-overflow:ellipsis;text-align:center"));
 assert.ok(css.includes(".app-competition-tabs{display:flex;gap:4px;overflow-x:auto"));
 assert.ok(css.includes("@media(max-width:620px){.app-competition-tabs{--app-competition-tab-mobile-width:max(92px,calc((100% - 8px)/2.5))}"));
 assert.ok(css.includes(".app-competition-tab{flex:0 0 var(--app-competition-tab-mobile-width);width:var(--app-competition-tab-mobile-width);min-width:var(--app-competition-tab-mobile-width);max-width:var(--app-competition-tab-mobile-width);min-height:34px;padding:7px 4px;font-size:clamp(10px,2.55vw,11px)"));
 for(const key of ["Standings","Fixtures","Stats","History","Rules","Awards","Rewards"])
  assert.equal((app.match(new RegExp("competitionTab"+key+":","g"))||[]).length,5,key);
});

test("COMPETITION-MOBILE-RETURN-01: all-competitions back link is desktop-only",()=>{
 const css=read("assets/app.css"),shared=read("competitions/_shared/index.html");
 assert.ok(css.includes(".app-competition-return{display:inline-flex;"),"desktop link unchanged");
 assert.ok(css.includes("@media(max-width:620px){.app-competition-header{"));
 assert.ok(css.includes(".app-competition-return{display:none}"),"hidden on mobile");
 assert.ok(shared.includes('class="app-competition-return app-link app-link-secondary" href="/competitions"'));
});


function renderedClubIdentity(club,fixture=false){
 const element=(tag,className='',textContent='')=>({tagName:tag,className,textContent,children:[],dataset:{},append(...nodes){this.children.push(...nodes)},appendChild(node){this.children.push(node);return node},setAttribute(){}});
 const walk=node=>[node,...node.children.flatMap(walk)];
 const source=read(fixture?'assets/competition-fixtures.js':'assets/competition-page.js');
 const name=fixture?'identity':'createStandingsRow';
 const start=source.indexOf(fixture?'  function participantName(':'  function '+name+'('),end=source.indexOf(fixture?'  function matchRow(':'  function bindSuppliedPanels(',start);
 // Include real participantName/nameSpans dependencies before evaluating identity.
 assert.ok(start>=0&&end>start);
 const key=ruleEngine.clubKey(club);
 const render=runInNewContext(source.slice(start,end)+';'+name,{
  document:{createElement:element},window:{fcRoutesRegistry:routeRegistry},
  decorateStanding(){},createCrestHost:()=>element('span'),element,word:()=>element('span'),isNeutral:()=>false,rules:ruleEngine,clubs:new Map([[key,club]])
 });
 return walk(fixture?render(key,true):render(club)).filter(node=>node.tagName==='a');
}

test("STANDINGS-LINK-01 compact table cells and navigable club names",()=>{
 const css=read("assets/app.css");
 assert.ok(css.includes(".app-world-standing-table tr>*{padding:3px 4px"));
 assert.ok(!css.includes(".app-world-standing-table tr>*{padding:5px 6px}"));
 assert.ok(css.includes(".app-world-standing-club-link:hover"));
 for(const club of clubs){
  const links=renderedClubIdentity(club);
  assert.equal(links.length,1);assert.equal(links[0].href,'/clubs/'+club.countryId.toLowerCase()+'/'+club.clubId+'/overview');
  assert.equal(links[0].textContent,club.primaryName||club.abbr);
 }
 // Actual compact/mobile hydration is additionally exercised in world-competition-runtime.test.mjs.
 const dev=read("tools/dev-standings-preview-client.mjs");
 assert.ok(dev.includes('clubLink.href = "/clubs/" + r.club.countryId.toLowerCase() + "/" + r.club.clubId + "/overview"'));
});

test("CLUB-NAV-02 links competition views to approved club routes and seasons",()=>{
 const preview=read("tools/dev-standings-preview-client.mjs");
 for(const club of clubs){
  const links=renderedClubIdentity(club,true);
  assert.equal(links.length,1);assert.equal(links[0].href,'/clubs/'+club.countryId.toLowerCase()+'/'+club.clubId+'/overview');
  assert.equal(publicRequestFile(links[0].href),'clubs/_shared/index.html');
 }
 // Actual domestic/cup History dialog season links and query encoding are covered by
 // competition-season-history-view.test.mjs; this test retains Fixtures and DEV identity checks.
 assert.ok(preview.includes('if(linked)name.href="/clubs/"+club.countryId.toLowerCase()+"/"+club.clubId+"/overview"'));
 const css=read("assets/club-page.css");
 assert.ok(css.includes("column-gap:16px;row-gap:8px"));
 assert.match(css,/\.club-color-value>\.club-color\{\s*display:block;box-sizing:border-box;inline-size:20px;/);
});

test("HISTORY-ARCHIVE-LINK-01 anchors have text-only hit areas and flags share native masks",()=>{
 const dev=read("tools/dev-standings-preview-client.mjs");
 const css=read("assets/app.css"),landing=read("assets/landing.css");
 assert.ok(dev.includes('const seasonLink=historyNode("a","app-history-dev-season-link app-world-standing-club-link")'));
 assert.ok(dev.includes('rank.append(label,historyIdentity(entry.club));row.append(rank)'));
 assert.ok(!dev.includes('button.addEventListener("click",()=>openHistorySeason(item.season))'));
 assert.ok(css.includes(".app-world-standing-club-link{display:inline;width:max-content;"));
 assert.ok(landing.includes('img[src*="assets/flags/"]{border-radius:0;clip-path:none;object-fit:contain}'));
});

test("FLAG-54 generated competition flags have vector 5:4 viewport",()=>{
 const pages=["competitions/index.html",...["it","eng","es","de","fr","pt","nl","br"].flatMap(country=>[1,2].map(tier=>"competitions/"+country+"-"+tier+"/index.html"))];
 for(const file of pages){
  const html=read(file),flags=[...html.matchAll(/<svg class="app-world-flag"[\s\S]*?<\/svg>/g)];
  assert.ok(flags.length>0,file+" must contain inline SVG flags");
  for(const [svg] of flags){
   assert.match(svg,/viewBox="0 0 5 4"/,file);
   assert.match(svg,/width="25" height="20"/,file);
   assert.match(svg,/<svg x="0" y="0" width="5" height="4" viewBox="[^"]+" preserveAspectRatio="none">/,file);
  }
 }
});

test("CLUB-COMPETITION-FULLWIDTH renders Competition after both top panels",()=>{
 const model=read("assets/club-model.js"),css=read("assets/club-page.css");
 assert.ok(model.includes("'</div><aside class=\"app-panel club-kits\""));
 assert.match(css,/\.club-overview-layout>\.club-competition\{\s*grid-column:1\/-1;/,
  'Competitions span the Overview grid regardless of CSS line breaks');
});

test('standings loading stays active until all overlapping requests finish',()=>{
 const {createStandingsLoading}=require('../assets/standings-loading.js');
 const states=[],loading=createStandingsLoading(value=>states.push(value));
 const first=loading.begin(),second=loading.begin();
 loading.set('bootstrap',false);
 first();assert.equal(states.at(-1),true);
 first();assert.equal(states.at(-1),true);
 second();assert.equal(states.at(-1),false);
 loading.set('api',true);assert.equal(states.at(-1),true);
 loading.set('api',false);assert.equal(states.at(-1),false);
});

test('every competition serves a sporting-value-free desktop and mobile standings skeleton',()=>{
 const ids=['br','de','eng','es','fr','it','nl','pt'].flatMap(c=>[c+'-1',c+'-2']).concat(['int-1','int-2']);
 for(const id of ids){
  const html=read('competitions/'+id+'/index.html');
  assert.ok(html.includes('dataset.fcStandingsLoading="true"'),id+' initializes before paint');
  const skeleton=html.match(/<div class="app-standings-skeleton" aria-hidden="true">([\s\S]*?)<!-- standings-skeleton-end -->/)?.[1];
  assert.ok(skeleton,id+' includes static skeleton');
  const capacity=id.startsWith('int-')?24:16;
  assert.equal((skeleton.match(/data-skeleton-row/g)||[]).length,capacity,id+' desktop rows');
  assert.equal((skeleton.match(/data-skeleton-mobile/g)||[]).length,capacity,id+' mobile rows');
  assert.doesNotMatch(skeleton,/data-world-club|id="/,id+' never renders confirmed sporting rows in the reserved shell');
  assert.doesNotMatch(skeleton,/<img|data-club-crest|data-skeleton-identity(?=[\s>])/,id+' anonymizes all club identities before API');
  assert.ok(html.indexOf('standings-loading.js')<html.indexOf('competition-page.js'));
  assert.ok(html.indexOf('data-fc-standings-first-paint-ready')>html.indexOf('<!-- standings-skeleton-end -->'));
  assert.ok(html.includes('id="competition-panel-standings" aria-busy="true"'));
 }
});

test('standings loading keeps aria-busy synchronized with initial DEV hydration',()=>{
 const attributes={},dataset={fcDevStandingsPending:'true'};let notify;
 const window={document:{documentElement:{dataset},getElementById:()=>({dataset:{fcHistoryContentReady:'true'},getAttribute:key=>attributes[key]??null,setAttribute:(key,value)=>attributes[key]=value})},MutationObserver:class{constructor(callback){notify=callback;}observe(){}}};
 runInNewContext(read('assets/standings-loading.js'),{window});
 window.fcStandingsLoading.set('bootstrap',false);
 assert.equal(dataset.fcStandingsLoading,'true');assert.equal(attributes['aria-busy'],'true');
 delete dataset.fcDevStandingsPending;notify();
 assert.equal(dataset.fcStandingsLoading,'false');assert.equal(attributes['aria-busy'],'false');
 const finish=window.fcStandingsLoading.begin();
 assert.equal(attributes['aria-busy'],'true');finish();assert.equal(attributes['aria-busy'],'false');
});

test('competition pages never inject obsolete cross-view season notices',()=>{
 const source=read('assets/competition-page.js'),router=read('assets/competition-tabs.js');
 assert.doesNotMatch(source,/const copy=\{en:'No published season data yet.'/);
 assert.doesNotMatch(source,/\.prepend\(live\)/);
 assert.doesNotMatch(source,/renderSource\(\)/);
 assert.match(router,/unavailable\.hidden=true/);
 assert.match(router,/unavailable\.textContent=''/);
 assert.match(router,/panels\[i\]\.hidden=!active;/);
});

test('Stats History and Awards have reusable static skeletons and prepaint release on every route',async()=>{
 const {renderViewSkeleton}=await import('../tools/competition-view-skeletons.mjs');
 for(const definition of manifest.competitions){
  for(const view of ['stats','history','awards']){
   const skeleton=renderViewSkeleton(definition,view);
   if(view==='awards')assert.match(skeleton,/aria-hidden="true"/);
   else if(view==='stats'){
    assert.equal((skeleton.match(/data-stats-view=/g)||[]).length,3);
    assert.doesNotMatch(skeleton,/fc-dev-stats-card|fc-dev-stats-leader-card|app-skeleton-bar/);
   }else{
    assert.equal((skeleton.match(/disabled tabindex="-1" aria-pressed="false"/g)||[]).length,2);
    assert.doesNotMatch(skeleton,/app-competition-stat-card|data-skeleton-archive-row|app-skeleton-bar/);
   }
   assert.doesNotMatch(skeleton,/data-world-club|data-club-crest|data-award-id|PENDING|No statistics yet/);
   const html=read('competitions/'+definition.slug+'/index.html');
   assert.ok(html.includes('data-view-skeleton-first-paint="'+view+'"'),definition.id+' '+view);
   assert.ok(html.includes('data-competition-skeleton="'+(view==='stats'?'stats-overview':view==='history'?'history-authoritative':'awards')+'"'));
  }
  assert.ok(read('competitions/'+definition.slug+'/index.html').includes('<link rel="stylesheet" href="/assets/competition-awards.css">'));
 }
 const {createStandingsLoading}=require('../assets/standings-loading.js');
 const common=[],local=[],loading=createStandingsLoading(value=>common.push(value),(view,value)=>local.push([view,value]));
 loading.set('bootstrap',false);
 const first=loading.beginView('stats'),second=loading.beginView('stats');
 assert.equal(common.at(-1),false,'A Stats request must not blank ready Standings/Fixtures');
 first();assert.deepEqual(local.at(-1),['stats',true]);
 second();assert.deepEqual(local.at(-1),['stats',false]);
});


test("Competition identity names stay consistent before and after hydration",()=>{
 const definitions=JSON.parse(readFileSync(new URL("../data/divisions.json",import.meta.url),"utf8"));
 const readIdentity=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
 const catalogues=["clubs/_shared/manifest.json","clubs/_shared/identity.json","competitions/_shared/manifest.json","competitions/_shared/compact.json"].map(readIdentity);
 for(const d of definitions){
  for(const manifest of catalogues){
   assert.equal(manifest.divisions.find(x=>x.id===d.id)?.name,d.name,d.id+" division name");
   if(manifest.competitions)assert.equal(manifest.competitions.find(x=>x.id===d.id)?.name,d.name,d.id+" competition name");
  }
  const html=readFileSync(new URL("../competitions/"+d.id.toLowerCase()+"/index.html",import.meta.url),"utf8");
  assert.ok(html.includes("<title>"+d.name+" — Football Conductor</title>"),d.id+" static title");
  assert.ok(html.includes('id="division-detail-name">'+d.name+"</span>"),d.id+" first-paint heading");
 }
 const oldName=["Crown","League"].join(" ");
 for(const path of ["competitions/eng-1/index.html","competitions/index.html","clubs/_shared/manifest.json","clubs/_shared/identity.json","admin/rewards/index.html","data/competition-identities.json"]){
  const contents=readFileSync(new URL("../"+path,import.meta.url),"utf8");
  assert.ok(!contents.includes(oldName),path+" obsolete name");
  assert.ok(contents.includes("Sword League"),path+" canonical name");
 }
});
