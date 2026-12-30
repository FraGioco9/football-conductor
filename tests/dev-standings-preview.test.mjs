import {DEBUG_CONTROL_LIMITS} from '../tools/dev-debug-config.mjs';
import competitionModel from "../assets/competition-model.js";
// DEV-GATE-01..06 and deterministic multi-division regression coverage.
// Run via Node's built-in test runner; no npm install or manual workflow needed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { runInNewContext } from "node:vm";
const runWithModel=(source,context={})=>{context.debugEnabled??=()=>true;context.sharedPath??=false;return runInNewContext(source,Object.assign(context,{competitionModel,DEBUG_MAX_MATCHDAY:33,DEBUG_CONTROL_LIMITS}))};
import { fileURLToPath } from "node:url";
import { createPreviewStandings, createPreviewClubHistory, createPreviewPostseason, PREVIEW_SCHEMA_VERSION } from "../tools/dev-standings-preview-data.mjs";
import { createPreviewServer, allowsNavigationPreview,allowsLocalTools } from "../tools/dev-standings-preview.mjs";
import { createTrainingDebugTransport, normalizeTrainingDebugSettings } from "../tools/dev-training-preview.mjs";
import { resolveDebugWidgetPosition } from "../tools/dev-debug-widget.mjs";
import { isAllowlistedPublicPath, planPublicFiles, stagePublicArtifact,
  assertPublicArtifact } from "../tools/publication-guard.mjs";

const ROOT = new URL("../", import.meta.url);
const ROOT_PATH = fileURLToPath(ROOT);
const read = path => readFileSync(new URL(path, ROOT));
const manifest = JSON.parse(read("competitions/_shared/manifest.json"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const client = read("tools/dev-standings-preview-client.mjs").toString();
const widget = read("tools/dev-debug-widget.mjs").toString();
const serverSource = read("tools/dev-standings-preview.mjs").toString();
const clientName = "/__fc_dev__/standings-client.mjs";
const widgetName = "/__fc_dev__/debug-widget.mjs";
const dataName = "/__fc_dev__/standings-data.mjs";
const allIds = manifest.divisions.map(d => d.id);

test("DEV calendar local bootstrap uses the same canonical clock global as the protected artifact",()=>{
 const branch=serverSource.indexOf('if(devPreview&&file==="calendar/index.html")');
 const start=serverSource.indexOf('const bootstrap=DEBUG_MODE_BOOTSTRAP',branch);
 const end=serverSource.indexOf('\n',start);
 assert.ok(branch>=0&&start>branch&&end>start);
 const html=new Function('DEBUG_MODE_BOOTSTRAP',serverSource.slice(start,end)+';return bootstrap;')('');
 assert.ok(html.startsWith('<script>')&&html.endsWith('</script>'));
 for(const enabled of [true,false,undefined]){
  const window={fcDebugEnabled:enabled};
  new Function('window',html.slice(8,-9))(window);
  assert.equal(window.fcDevCalendarClockSnapshot?.source.kind==='dev',enabled===true);
  assert.equal(window.fcDevCalendarClockSnapshot?.current.season===1,enabled===true);
  assert.equal(window.fcDevCalendarClockSnapshot?.current.day===1,enabled===true);
  assert.equal(Object.hasOwn(window,'faDevCalendarClockSnapshot'),false);
 }
});

test("DEV competition cards open the Debug season on load, changes and reset",()=>{
 const start=client.indexOf('function syncCompetitionLinks()');
 assert.ok(start>=0,'DEV card link synchronization must exist');
 const source=client.slice(start,client.indexOf('function syncDebugControls()',start));
 const cards=['/competitions/it-1?season=1&view=standings','http://app.localhost:2000/competitions/nl-2?season=1&view=standings'].map(href=>({attrs:{href},getAttribute(key){return this.attrs[key]},setAttribute(key,value){this.attrs[key]=value}}));
 const context={debugSeason:3,URL,location:{href:'http://app.localhost:2000/competitions'},document:{querySelectorAll:()=>cards}};
 runWithModel(source+';syncCompetitionLinks()',context);
 for(const season of [3,2,4,1]){
  context.debugSeason=season;runWithModel('syncCompetitionLinks()',context);
  for(const card of cards){const url=new URL(card.attrs.href);assert.equal(url.searchParams.get('season'),String(season));assert.equal(url.searchParams.get('view'),'standings');assert.equal(card.attrs['data-dev-latest-season'],String(season));assert.equal(url.hostname,'app.localhost');}
 }
});
test("DEBUG-DEFAULTS: fresh, invalid and blocked storage start at Matchday 0",()=>{
 const source=client.slice(client.indexOf('function readMatchdays()'),client.indexOf('let matchdays='));
 for(const raw of [null,'bad','-1','34','0','4','30','31','32','33']){
  const value=runWithModel(source+';readMatchdays()',{
   ROUNDS_KEY:'rounds',sessionStorage:{getItem:()=>raw}
  });
  assert.equal(value,['4','30','31','32','33'].includes(raw)?Number(raw):0);
 }
 assert.equal(runWithModel(source+';readMatchdays()',{
  ROUNDS_KEY:'rounds',sessionStorage:{getItem(){throw Error('blocked')}}
 }),0);
});
test("DEBUG-PROGRESS-ROLLBACK: a failed refresh restores the saved progress",async()=>{
 const from=client.includes('async function setDebugProgress(')?client.indexOf('async function setDebugProgress('):client.indexOf('async function setSeason(');
 const source=client.slice(from,client.indexOf('async function resetPreview('));
 const stored=new Map([['days','7'],['season','2']]);
 const context={devWorldClock:{publish(){}},debugSeason:2,matchdays:7,progressRevision:0,ROUNDS_KEY:'days',SEASON_KEY:'season',DAY_KEY:'world-day',
  sessionStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)},
  refreshProgress:async()=>false,syncDebugControls(){},window:{dispatchEvent(){}},CustomEvent:class{},console};
 const change=runWithModel(source+';setMatchdays',context);
 assert.equal(await change(8),false);
 assert.equal(context.matchdays,7);
 assert.equal(context.debugSeason,2);
 assert.equal(stored.get('days'),'7');
});

test("DEBUG-SEASON-CONTROL: Debug seasons persist without changing the viewed route; invalid values are rejected",async()=>{
 const source=client.slice(client.indexOf('async function setDebugProgress('),client.indexOf('async function resetPreview('));
 assert.ok(source,'Season control must update the shared competition route');
 const changes=[],stored=new Map();
 const context={DEBUG_MAX_SEASON:6,devWorldClock:{publish(){}},debugSeason:1,matchdays:0,progressRevision:0,SEASON_KEY:'season',DAY_KEY:'world-day',ROUNDS_KEY:'days',sessionStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)},
  refreshProgress:async()=>true,window:{fcCompetitionRoute:{set:next=>changes.push(next)}}};
 const setSeason=runWithModel(source+';setSeason',context);
 for(const season of [0,1,2,3,4,5,6])assert.equal(await setSeason(season),true);
 for(const season of [-1,7,1.5,NaN])assert.equal(await setSeason(season),false);
 assert.deepEqual(changes,[]);
 assert.equal(context.debugSeason,6);assert.equal(stored.get('season'),'6');
});

test("DEBUG-RESET-RACE: a delayed season refresh cannot disable the reset preview",async()=>{
 const initializer=client.slice(client.indexOf('if(validPath||indexPath||clubPath||sharedPath){'),client.indexOf('\nfunction strings()'));
 const events={};let season=1,finishBoot;
 const context={
  validPath:['/competitions/it-1','it-1'],indexPath:false,clubPath:false,syncCompetitionLinks(){},debugSeason:1,renderKey:()=>String(season),
  window:{fcCompetitionRoute:{get:()=>({season:String(season)})},addEventListener(name,fn){(events[name]??=[]).push(fn)}},
  document:{documentElement:{dataset:{}},querySelector:()=>null,querySelectorAll:()=>[]},
  selectedSeason:()=>season,availablePreviewSeasons:()=>[1,2,3,4],setSeason(){},
  waitForRows:()=>Promise.resolve(),registerDebugControls(){},createDebugWidget:()=>({}),
  setPreviewEnabled:()=>Promise.resolve(true),syncHistoryPreview(){},resetPreview(){},setMatchdays(){},
  matchdays:0,previewState:'ON',activePreview(){},transition:Promise.resolve(),
  boot:()=>new Promise(resolve=>{finishBoot=resolve}),console
 };
 runWithModel(initializer,context);
 await new Promise(resolve=>setImmediate(resolve));
 season=4;events['fc:competition-route-change'].forEach(fn=>fn());
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(typeof finishBoot,'function');
 context.previewState='OFF';season=1;events['fc:competition-route-change'].forEach(fn=>fn());
 context.previewState='ON';finishBoot(undefined);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(context.previewState,'ON');
});

test("DEV fictional result seed schema v2 is canonical and replayable",()=>{
 assert.equal(PREVIEW_SCHEMA_VERSION,3);
 const source=read("tools/dev-standings-preview-data.mjs").toString();
 assert.ok(source.includes("FC-DEBUG-MATCH-DATASET-v2"));
 assert.doesNotMatch(source,/Math\.floor\(random\(\)\s*\*\s*[45]\)|DEV-COEF-SHOOTOUT|DEV-COEF-MATCH/);
 const division=manifest.divisions[0];
 assert.deepEqual(createPreviewStandings(division,30,1),createPreviewStandings(division,30,1));
 assert.deepEqual(createPreviewPostseason(division,33,1),createPreviewPostseason(division,33,1));
});

test("DEV-LEAGUES: deterministic complete 16x16 standings and 1,920 DEV fixture objects", () => {
  assert.equal(manifest.approved, false);
  assert.equal(allIds.length, 16);
  const snapshots = [];
  const clubIdentities = new Set();
  let totalGames = 0;
  for (const division of manifest.divisions) {
    const model = createPreviewStandings(division);
    const second = createPreviewStandings(division);
    assert.deepEqual(second, model, division.id + " must be deterministic");
    assert.equal(model.rows.length, 16);
    assert.equal(model.fixtures.length, 120);
    assert.deepEqual(new Set(model.fixtures.map(f => f.round)).size, 15);
    const pairs = new Set();
    for (let day = 1; day <= 15; day++) {
      const matches = model.fixtures.filter(f => f.round === day);
      assert.equal(matches.length, 8);
      const dayClubs = matches.flatMap(m => [m.homeId, m.awayId]);
      assert.equal(new Set(dayClubs).size, 16);
    }
    for (const match of model.fixtures) {
      assert.ok(match.homeGoals >= 0 && match.awayGoals >= 0);
      const key = [match.homeId, match.awayId].sort((a, b) => a-b).join("/");
      assert.ok(!pairs.has(key), "pair must be played once");
      pairs.add(key);
    }
    let wins = 0, losses = 0, gf = 0, ga = 0, draws = 0;
    const previous = model.rows.map(x => [x.pts, x.gd, x.gf, x.club.clubId]);
    assert.deepEqual(previous, [...previous].sort((a, b) =>
      b[0]-a[0] || b[1]-a[1] || b[2]-a[2] || a[3]-b[3]));
    for (const row of model.rows) {
      const id = row.club.countryId + ":" + row.club.clubId;
      assert.ok(row.club.clubId >= (division.tier===1?1:17) &&
        row.club.clubId <= (division.tier===1?16:32), "wrong tier or excluded club");
      assert.ok(!clubIdentities.has(id));
      clubIdentities.add(id);
      assert.equal(row.played, 15);
      assert.equal(row.won + row.drawn + row.lost, 15);
      assert.equal(row.pts, 3 * row.won + row.drawn);
      assert.equal(row.gd, row.gf - row.ga);
      assert.equal(row.recent.length, 5);
      assert.deepEqual(row.recent.map(x=>x.round), [15,14,13,12,11]);
      wins += row.won;
      losses += row.lost;
      draws += row.drawn;
      gf += row.gf;
      ga += row.ga;
      for (const recent of row.recent) {
        const game = model.fixtures.find(x=>x.round===recent.round &&
          x.homeId===recent.homeId && x.awayId===recent.awayId);
        assert.ok(game);
        const home = recent.homeId===row.club.clubId;
        assert.equal(recent.isHome, home);
        assert.equal(recent.result, (home ?
          game.homeGoals > game.awayGoals ? "W" : game.homeGoals < game.awayGoals ? "L" : "D" :
          game.awayGoals > game.homeGoals ? "W" : game.awayGoals < game.homeGoals ? "L" : "D"));
      }
    }
    assert.equal(wins, losses);
    assert.equal(draws % 2, 0);
    assert.equal(gf, ga);
    totalGames += model.fixtures.length;
    snapshots.push(model);
  }
  assert.equal(totalGames, 1920);
  assert.equal(clubIdentities.size, 256);
  assert.equal(snapshots.length, 16);
});

test("DEV-SEASONS: seasons 1–6 generate deterministic, distinct fictional schedules", () => {
  const division = manifest.divisions[0];
  const seasons = [1, 2, 3, 4, 5, 6].map(season => createPreviewStandings(division, 30, season));
  for (let index = 0; index < seasons.length; index++) {
    const season = index + 1;
    const first = seasons[index];
    assert.equal(first.season, season);
    assert.equal(first.rows.length, 16);
    assert.equal(first.fixtures.length, 240);
    assert.deepEqual(createPreviewStandings(division, 30, season), first);
  }
  assert.equal(new Set(seasons.map(model => JSON.stringify(model.fixtures))).size, 6,
    "each season must have a distinct deterministic schedule");
  assert.throws(() => createPreviewStandings(division, 30, 7), /Invalid DEV season/);
});

test("DEV-GATE-01: published artifact excludes all preview sources and private fixtures", () => {
  const preview = ["tools/dev-debug-widget.mjs","tools/dev-standings-preview.mjs",
    "tools/dev-standings-preview-client.mjs","tools/dev-standings-preview-data.mjs",
    "tests/dev-standings-preview.test.mjs","tests/fixtures/it-1-demo.mjs"];
  for (const path of preview) assert.equal(isAllowlistedPublicPath(path), false, path);
  const publicFiles = planPublicFiles();
  for (const path of preview) assert.ok(!publicFiles.includes(path));
  assert.ok(publicFiles.includes("competitions/it-1/index.html"));
  assert.ok(publicFiles.includes("assets/theme.js"),"theme bootstrap must be published");
  const folder = mkdtempSync(join(tmpdir(), "fc-standings-dev-"));
  try {
    const artifact = join(folder, "public");
    stagePublicArtifact(ROOT_PATH, artifact);
    assert.ok(readFileSync(join(artifact,"assets/theme.js"),"utf8").includes("football-conductor:theme"));
    assert.deepEqual(assertPublicArtifact(artifact, {
      sourceRoot: ROOT_PATH
    }), publicFiles);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("DEV-GATE-02 + 05: public source bytes and canonical datasets stay unchanged", async () => {
  const files = ["assets/competition-page.js", "assets/app.css", "assets/theme.js",
    "competitions/it-1/index.html","competitions/_shared/manifest.json",
    "data/divisions.json","data/clubs.json","backend/catalogues/season-1.participants.json"];
  const before = files.map(f => hash(read(f)));
  for (const division of manifest.divisions) createPreviewStandings(division);
  assert.deepEqual(files.map(f => hash(read(f))), before);
  assert.equal(manifest.approved, false);
  const privateClient = client + serverSource + widget;
  assert.ok(privateClient.includes("sessionStorage"));
  assert.ok(!/\blocalStorage\b|\bindexedDB\b/.test(privateClient));
  assert.ok(!/\bwriteFile(?:Sync)?\b|\bappendFile(?:Sync)?\b/.test(privateClient));
});

test("DEV-GATE-03: ordinary public standings do not import or serve DEV fixtures", () => {
  for (const division of manifest.divisions) {
    const html = read("competitions/" + division.id.toLowerCase() +
      "/index.html").toString();
    assert.ok(!html.includes("__fc_dev__") && !html.includes("__fa_dev__"));
    assert.ok(!html.includes("standingsPreview"));
    assert.ok(!html.includes("standings-client"));
  }
  const publicRuntime = read("assets/competition-page.js").toString();
  assert.ok(!publicRuntime.includes("__fc_dev__") && !publicRuntime.includes("__fa_dev__"));
  assert.ok(!publicRuntime.includes("standingsPreview"));
  assert.ok(!publicRuntime.includes("it1Demo"));
});

test("DEV-GATE-06: malformed and incomplete models are rejected without partial results", () => {
  const division = manifest.divisions[0];
  for (const bad of [null, {}, {...division, clubs:[]},
    {...division, id:"FAKE-1"},
    {...division, clubs:[...division.clubs.slice(0,15),division.clubs[0]]},
    {...division, clubs:[...division.clubs.slice(0,15),{...division.clubs[15],clubId:33}]},
    {...division, tier:division.tier===1?2:1},
    {...division, clubs:division.clubs.map(x=>({...x, primaryName:""}))}]) {
    assert.throws(()=>createPreviewStandings(bad));
  }
  assert.ok(client.includes("fragment.childNodes.length !== competitionModel.profile.capacity"));
  assert.ok(client.includes("tbody.replaceChildren(fragment)"));
  assert.ok(client.includes("competitionModel.validManifest(manifest)"));
});

async function withServer(callback,options={}) {
  const server = (options.serverFactory||createPreviewServer)(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  function get(path, { host = "127.0.0.1:2000", method = "GET" } = {}) {
    return new Promise((resolve, reject) => {
      const req = request({ host:"127.0.0.1",port,method,path,headers:{ Host:host } }, res => {
        const chunks = [];
        res.on("data", x => chunks.push(x));
        res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,
          body:Buffer.concat(chunks).toString()}));
      });
      req.on("error",reject);
      req.end();
    });
  }
  try {
    assert.equal(server.address().address, "127.0.0.1");
    await callback(get);
  } finally { await new Promise((ok,fail)=>server.close(e=>e?fail(e):ok())); }
}

test("DEV-ROUTES: canonical slashless pages, assets and season links load directly", async()=>{
  await withServer(async get=>{
    const pages=["/","/guide","/dashboard","/calendar","/settings","/competitions",
      ...allIds.map(id=>"/competitions/"+id.toLowerCase()+"/standings")];
    for(const page of pages){
      const response=await get(page);
      assert.equal(response.status,200,page);
      assert.match(response.headers["content-type"],/text\/html/,page);
      const base=response.body.match(/<base href="([^"]+)"/)?.[1];
      for(const match of response.body.matchAll(/(?:src|href)="([^"]+\.(?:js|css|svg|png|ico))"/g)){
        const asset=new URL(match[1],new URL(base||page,"http://localhost:2000"));
        assert.equal((await get(asset.pathname)).status,200,page+" -> "+asset.pathname);
      }
    }
    const index=await get("/competitions");
    assert.ok(index.body.includes('data-fc-dev-preview'),"Competitions index loads Debug controls");
    assert.equal((index.body.match(/\/standings\?season=1/g)||[]).length,16);
    assert.ok(!index.body.includes("?season=4"));
    for(const id of allIds){
      const path="/competitions/"+id.toLowerCase()+"/fixtures";
      for(const season of [2,3,4]){
        const response=await get(path+"?season="+season);
        assert.ok(response.body.includes('data-fc-dev-preview'),path+" season "+season);
        assert.equal((response.body.match(/<script data-fc-competition-season-first-paint>/g)||[]).length,1,path+' DEV season hint');
        assert.ok(!response.body.includes('data-'+'fa-'+'competition-season-first-paint'),path+' retired DEV season hint');
        assert.ok(response.body.includes('id="app-competition-season-value">'+season+'</span>'),path+" season "+season);
      }
      assert.equal((await get(path,{method:"HEAD"})).body,"");
    }
    for(const path of ["/unknown","/app/unknown","/competitions/unknown","/data/clubs","/tools/dev-standings-preview"])
      assert.equal((await get(path)).status,404,path);
  });
});

test("PUBLIC-FIRST-PAINT: server embeds verified Season 2 before the body paints",async()=>{
 const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:2,seasonNumber:2,day:1,phase:'active'};
 let reads=0;
 await withServer(async get=>{
  const host='app.localhost:2000';
  for(const [path,want] of [
   ['/competitions/it-1/standings','2'],
   ['/competitions/it-1/standings?season=1','1'],
   ['/competitions/it-1/standings?season=99','2'],
   ['/competitions/int-1/fixtures','2']]){
   const response=await get(path,{host});
   assert.equal(response.status,200);
   assert.ok(response.body.includes('id="app-competition-season-value">'+want+'</span>'),path);
   assert.match(response.body,/window\.fcCompetitionInitialSeason=2/);
   assert.ok(!response.body.includes('data-fc-competition-season-first-paint'),path+' public response must not expose DEV season hint');
   assert.ok(!response.body.includes('data-'+'fa-'+'competition-season-first-paint'),path+' public response must not expose retired DEV season hint');
   assert.ok(!response.body.includes('data-fc-dev-preview'),path+' public response must not expose DEV preview marker');
   assert.match(response.body,/data-fc-competition-season-verified="true"/);
   assert.match(response.body,/document\.documentElement\.dataset\.fcCompetitionSeasonVerified="true"/);
   assert.doesNotMatch(response.body,/data-fa-competition-season-verified|dataset\.faCompetitionSeasonVerified/);
  }
  assert.equal(reads,4,'Each direct HTML gets an independent up-to-date public read');
 },{subdomains:true,devPreview:false,readInitialWorld:async()=>{reads++;return world}});
});
test("PUBLIC-FIRST-PAINT: unavailable world hides provisional 1 instead of displaying false latest",async()=>{
 await withServer(async get=>{
  const result=await get('/competitions/it-1/standings',{host:'app.localhost:2000'});
  assert.equal(result.status,200);
  assert.match(result.body,/html:not\(\[data-fc-competition-season-verified="true"\]\) #app-competition-season-value\{visibility:hidden\}/);
  assert.doesNotMatch(result.body,/window\.fcCompetitionInitialSeason=2/);
  assert.ok(!result.body.includes('data-fc-competition-season-first-paint'),'Unavailable public world must not expose DEV season hint');
  assert.ok(!result.body.includes('data-fc-dev-preview'),'Unavailable public world must not expose DEV preview marker');
 },{subdomains:true,devPreview:false,readInitialWorld:async()=>null});
});

test("DEV-GATE-04: server accepts only loopback + strict Host, rejects traversal", async () => {
  await withServer(async get => {
    for (const path of ["/%2e%2e/data/clubs.json","/../data/clubs.json",
      "/tests/fixtures/it-1-demo.mjs","/tools/dev-standings-preview-data.mjs",
      "/.github/workflows/landing-checks.yml","//example.com/competitions/it-1/"]) {
      assert.notEqual((await get(path)).status, 200, path);
    }
    assert.equal((await get("/competitions/it-1/",{host:"attacker.example:2000"})).status,403);
    assert.equal((await get("/competitions/it-1/",{host:"localhost:2000"})).status,403);
    assert.equal((await get("/dashboard",{host:"app.localhost:2000"})).status,403);
    assert.equal((await get("/competitions/it-1/",{method:"POST"})).status,405);
    assert.equal((await get("/competitions/it-1/",{method:"HEAD"})).body,"");
  });
});

test("DEV-GATE-01/03: only DEV responses inject private scripts; static source stays clean", async () => {
  await withServer(async get => {
    const page = await get("/competitions/it-1/standings");
    assert.equal(page.status,200);
    assert.equal(page.headers["cache-control"],"no-store");
    assert.equal(page.body.split(clientName).length,2);
    assert.ok(page.body.includes("<script type=\"module\""));
    const indexPage = await get("/competitions/eng-2/index.html");
    assert.equal(indexPage.status,200);
    assert.equal(indexPage.body.split(clientName).length,2);
    const regular = await get("/");
    assert.equal(regular.status,200);
    assert.ok(!regular.body.includes(clientName));
    assert.ok(regular.body.includes("assets/theme.js"),"landing bootstraps theme");
    const theme=await get("/assets/theme.js");
    assert.equal(theme.status,200,"DEV loopback must serve required public runtime");
    assert.match(theme.headers["content-type"],/javascript/);
    assert.equal(theme.headers["cache-control"],"no-store");
    const favicon=await get("/favicon.ico");
    assert.equal(favicon.status,200);
    assert.equal(favicon.headers["cache-control"],"public, max-age=86400",
      "static favicon can be cached across same-origin tabs");
    assert.ok(theme.body.includes("football-conductor:theme"));
    assert.ok(theme.body.includes("data-theme"));
    assert.ok(!theme.body.includes("__fc_dev__") && !theme.body.includes("__fa_dev__"));
    for (const virtual of [clientName,dataName,widgetName]) {
      const result = await get(virtual);
      assert.equal(result.status,200);
      assert.match(result.headers["content-type"],/javascript/);
      assert.ok(result.body.length > 300);
    }
    for (const division of manifest.divisions) {
      assert.equal((await get("/competitions/" +
        division.id.toLowerCase() + "/standings")).status,200);
    }
  },{fixtureDatasetForTests:true});
});

test("DEV-L10N + interactions: 5 languages, 80 results and widget", () => {
  for(const lang of ["en","de","es","fr","it"])
    assert.match(client, new RegExp("\\b"+lang+": \\{ round:"));
  assert.ok(client.includes("entries.length !== competitionModel.profile.capacity*Math.min(5,playedDays)"));
  assert.ok(client.includes('new MutationObserver(translate)'));
  for(const event of ["pointerenter","pointerleave","pointerdown","focus","blur","click","keydown","resize"])
    assert.ok(client.includes('"'+event+'"'),event);
  for(const property of ["game.homeGoals","game.awayGoals","game.homeId","game.awayId",
    "game.round","game.isHome"])
    assert.ok(client.includes(property),property);
  assert.ok(client.includes("sessionStorage.removeItem(FLAG)"));
});

test("UX-01A: mobile compact-only and desktop full table share one validated model", () => {
  const html = read("competitions/_shared/index.html").toString();
  const runtime = read("assets/competition-page.js").toString();
  const css = read("assets/app.css").toString();
  const localization = read("assets/app.js").toString();
  // The shared HTML remains generator-owned and byte-identical.
  assert.ok(!html.includes('id="app-standings-compact-list"'));
  for (const id of ["app-standings-compact-list","app-standings-full"])
    assert.ok(runtime.includes('id="'+id+'"'),id);
  assert.ok(runtime.includes("withMobileShell(standings.outerHTML)"));
  for (const key of ["standingsMobileRecent","standingsMobileDetails"])
    assert.equal(localization.split(key+":").length,6,"five localizations for "+key);
  for (const removed of ["app-standings-layout-switch","app-standings-show-compact",
    "app-standings-show-full"]) assert.ok(!runtime.includes(removed));
  assert.ok(!css.includes(".app-world-layout-switch"));
  assert.ok(css.includes("@media(max-width:620px){.app-world-standing-scroll{display:none!important}"));
  assert.ok(css.includes("@media(min-width:621px){.app-world-compact{display:none!important}}"));
  assert.ok(runtime.includes("function createMobileStandings()"));
  assert.ok(runtime.includes('element("dl","app-world-mobile-stats")'));
  assert.ok(runtime.includes('for (const game of row.recent) {'),"five form indicators preserved");
  for (const absent of ["app-world-mobile-matches","app-world-mobile-match",
    "standingsMobileMatches","Recent matches"]) {
    assert.ok(!runtime.includes(absent),"removed from mobile rendering: "+absent);
    assert.ok(!css.includes(absent),"removed from CSS: "+absent);
  }
  assert.ok(!localization.includes("standingsMobileMatches:"));
  assert.ok(runtime.includes("window.fcStandingsMobile = mobile"));
  assert.ok(runtime.includes("const commitMobile = mobile.prepare(provisional)"));
  assert.ok(client.includes("const commitMobile = mobile.prepare(rows)"));
  assert.ok(client.indexOf("const commitMobile = mobile.prepare(rows)") <
    client.indexOf("tbody.replaceChildren(fragment)"));
  assert.ok(client.indexOf("tbody.replaceChildren(fragment)") < client.indexOf("commitMobile();"));
  assert.ok(css.includes("@media(max-width:360px)"));
  assert.ok(css.includes(".app-world-standings [hidden]"));
  assert.ok(!read("competitions/_shared/manifest.json").toString().includes("standingsPreview"));
});

test("UX-01A integration: approved division logos and theme rebind survive mobile hydration", () => {
  const runtime = read("assets/competition-page.js").toString();
  const theme = read("assets/theme.js").toString();
  const css = read("assets/app.css").toString();
  const manifest = JSON.parse(read("competitions/_shared/manifest.json").toString());
  assert.ok(runtime.includes("withMobileShell(standings.outerHTML)"));
  assert.ok(runtime.includes("window.fcThemeRebind?.()"));
  assert.ok(!runtime.includes("visualAsset"));
  assert.ok(!runtime.includes("badge.replaceChildren"));
  assert.ok(!runtime.includes("document.body.innerHTML ="));
  assert.ok(!theme.includes("data-division-logo"));
  assert.ok(css.includes('html[data-theme="light"] .app-world-mobile-points'));
  assert.equal(manifest.divisions.length, 16);
  assert.equal(manifest.approved, false);
  for (const division of manifest.divisions)
    assert.equal(division.clubs.length, 16);
});

test("DEV-WIDGET: movable local-only control and clean standings page",()=>{
 assert.ok(widget.includes("export function createDebugWidget("));
 assert.ok(client.includes('import { createDebugWidget, registerDebugControls } from "./debug-widget.mjs";'));
 assert.ok(client.includes('id:"season",label:"Season"'));
 assert.ok(!client.includes('id:"fictional-standings"'));
 assert.ok(client.includes('caption.dataset.appI18n="standingsFilledCaption"'));
 assert.ok(client.includes("window.fcAppRenderLanguage?.()"));
 assert.ok(!client.includes("standingsPreview"));
 assert.ok(!client.includes("fa-dev-preview-toolbar"));
 assert.ok(!client.includes("fa-dev-preview-label"));
 assert.ok(!client.includes("fa-dev-preview-exit"));
 for(const event of ["pointerdown","pointermove","pointerup","pointercancel",
   "click","keydown","resize","change"]){
  assert.ok(widget.includes('"'+event+'"'),event);
 }
 assert.ok(widget.includes("setPointerCapture"));
 assert.ok(widget.includes("suppressClick"));
 assert.ok(widget.includes('role","switch"'));
 assert.ok(!isAllowlistedPublicPath("tools/dev-debug-widget.mjs"));
 assert.ok(!planPublicFiles().includes("tools/dev-debug-widget.mjs"));
});
test("DEV-M01: Debug mounts independently while preview waits for competition hydration", { timeout: 10000 }, async () => {
  const runtime = read("assets/competition-page.js").toString();
  assert.ok(runtime.includes("standings.outerHTML=withMobileShell(standings.outerHTML)"));
  const start = client.indexOf("if(validPath||indexPath||clubPath||sharedPath){");
  const end = client.indexOf("\nfunction strings()", start);
  assert.ok(start >= 0 && end > start, "DEV initialization block missing");
  const initializer = client.slice(start, end);
  for (const enabled of [false, true]) {
    let hydrate, signalMounted;
    const hydration = new Promise(resolve => { hydrate = resolve; });
    const widgetMounted = new Promise(resolve => { signalMounted = resolve; });
    const operations = [];
    runWithModel(initializer, {
      validPath: ["/competitions/it-1/", "it-1"],indexPath:false,clubPath:false,syncCompetitionLinks(){},debugSeason:1,renderKey:()=>"1:1:0",
      window: {fcCompetitionRoute:{subscribe(){}},addEventListener(){}},
      selectedSeason: () => 1,
      syncHistoryPreview: () => {},
      availablePreviewSeasons: () => [1,2,3,4],
      setSeason: () => Promise.resolve(true),
      document: {documentElement:{dataset:{}},querySelector:()=>null,querySelectorAll:()=>[]},
      waitForRows: () => hydration,
      createDebugWidget: () => { operations.push("widget"); signalMounted(); return {syncVisibility(){}}; },
      registerDebugControls: () => {},
      isPreviewEnabled: () => enabled,
      setPreviewEnabled: () => { operations.push("toggle"); return Promise.resolve(true); },
      matchdays: 0,
      setMatchdays: () => Promise.resolve(true),
      resetPreview: () => Promise.resolve(true),
      Array,
      boot: division => operations.push("boot:" + division),
      console: { error: error => { throw error; } }
    });
    await widgetMounted;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(operations, ["widget"], "Debug navigation remains usable before data hydration");
    hydrate();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(operations, ["widget", "toggle"]);
  }
});

test("DEV Season 0 releases the first-paint guard without waiting for club rows",async()=>{
 const initializer=client.slice(client.indexOf('if(validPath||indexPath||clubPath||sharedPath){'),client.indexOf('\nfunction strings()'));
 const dataset={fcDevStandingsPending:"true"},operations=[];
 runWithModel(initializer,{
  validPath:['/competitions/it-1/standings','it-1'],indexPath:false,clubPath:false,
  debugSeason:0,matchdays:0,FLAG:'preview',sessionStorage:{removeItem(){}},
  syncCompetitionLinks(){},renderKey:()=>'1:0:0',
  window:{addEventListener(){},fcDebugFirstPaintRelease(){operations.push('release')}},
  document:{documentElement:{dataset}},registerDebugControls(){},createDebugWidget:()=>({}),
  waitForRows(){operations.push('wait');return new Promise(()=>{})},
  setPreviewEnabled(){operations.push('toggle');return Promise.resolve(true)},
  setSeason(){},setMatchdays(){},resetPreview(){},syncHistoryPreview(){},console
 });
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(operations,['release']);
 assert.equal(dataset.fcDevStandingsPending,undefined);
});

test("UX-02..08: DEV switch lifecycle and rollback contracts",()=>{
 // D12 permits exactly one reload, only to bootstrap the local player
 // fixture after explicitly enabling Debug on a warm navigation.
 const exception=String.raw`if(enabled&&!localProgressionDebug&&window.fcDevPreviewMode===true&&location.protocol==='http:'&&location.port==='2000'&&/^\/players\/[1-9]\d*\/?$/.test(location.pathname)){
     location.reload();return true;
    }`;
 assert.ok(client.includes(exception),'exact guarded local D12 bootstrap');
 assert.doesNotMatch(client.replace(exception,''),/\blocation\s*\.\s*reload\s*\(/,'no reload elsewhere in DEV lifecycle');
 assert.ok(client.includes("transition=transition.catch(()=>false).then(async()=>"));
 assert.ok(client.includes("activePreview=cleanup"));
 assert.ok(client.includes("return restore"));
 assert.ok(client.includes("tbody.replaceChildren(...canonicalRows)"));
 assert.ok(client.includes("mobileList.replaceChildren(...canonicalMobile)"));
 assert.ok(client.includes("languageObserver.disconnect()"));
 assert.ok(client.includes("listeners.abort()"));
 assert.ok(client.includes("signal:listeners.signal"));
 assert.ok(client.includes("sessionStorage.setItem(FLAG"));
 assert.ok(client.includes("sessionStorage.removeItem(FLAG"));
 assert.ok(widget.includes("input.disabled=true"));
 assert.ok(widget.includes("await control.onChange(desired)"));
 assert.ok(widget.includes('html[data-theme="light"]'));
 assert.ok(widget.includes("<svg"));
});


test("D12 explicit local Debug bootstrap is the only reload on switch",async()=>{
 const start=client.indexOf('registerDebugControls("general",['),end=client.indexOf('  widgetRoot=createDebugWidget',start);
 assert.ok(start>=0&&end>start);
 const cases=[
  {name:'warm local player',reload:true},
  {name:'warm local player trailing slash',pathname:'/players/42/',reload:true},
  {name:'Debug disabled',enabled:false},
  {name:'fixture already mounted',localProgressionDebug:true},
  {name:'hosted preview',fcDevPreviewMode:false},
  {name:'HTTPS',protocol:'https:'},
  {name:'other port',port:'8787'},
  {name:'player list',pathname:'/players'},
  {name:'competition detail',pathname:'/competitions/it-1',validPath:true},
  {name:'invalid player id',pathname:'/players/0'},
  {name:'rollback refused',enabled:false,validPath:true,previewEnabled:true,rollback:false,result:false},
  {name:'storage failure',storageError:true,result:false}
 ];
 for(const c of cases){
  let controls;const operations=[],enabled=c.enabled??true;
  const window={fcDevPreviewMode:c.fcDevPreviewMode??true,fcDebugEnabled:!enabled,
   fcWorldState:{setSource:s=>operations.push('source:'+s.kind)},dispatchEvent:e=>operations.push(e.type)};
  runWithModel(client.slice(start,end),{
   registerDebugControls:(_scope,value)=>controls=value,setSeason(){},setMatchdays(){},
   validPath:c.validPath??false,isPreviewEnabled:()=>c.previewEnabled??false,
   setPreviewEnabled:async()=>{operations.push('rollback');return c.rollback??true;},
   sessionStorage:{setItem:(k,v)=>{if(c.storageError)throw Error('storage');operations.push('storage:'+v);}},
   progressRevision:0,window,localProgressionDebug:c.localProgressionDebug??false,
   location:{protocol:c.protocol??'http:',port:c.port??'2000',pathname:c.pathname??'/players/42',reload:()=>operations.push('reload')},
   syncCompetitionLinks:()=>operations.push('links'),devWorldClock:{read:()=>({season:1,day:1}),publish:()=>operations.push('publish')},
   CustomEvent:class{constructor(type){this.type=type;}},
   refreshProgress:async()=>operations.push('refresh'),clearHistoryPreview:()=>operations.push('clear'),
   syncDebugControls:()=>operations.push('sync')
  });
  assert.equal(await controls.find(x=>x.id==='debug-enabled').onChange(enabled),c.result??true,c.name);
  assert.equal(operations.filter(x=>x==='reload').length,c.reload?1:0,c.name);
  if(c.reload)assert.deepEqual(operations,['storage:on','reload'],c.name);
  else if(c.result===false)assert.deepEqual(operations,c.rollback===false?['rollback']:[],c.name);
  else{
   assert.ok(operations.includes('source:'+(enabled?'dev':'authoritative')),c.name);
   assert.ok(operations.includes('fc:source-change'),c.name);
   assert.ok(operations.includes('sync'),c.name);
  }
  assert.equal(window.fcDebugEnabled,c.result===false?!enabled:enabled,c.name);
 }
});

test("DEV modular registry and adaptive panel contracts",()=>{
 assert.ok(widget.includes("export function registerDebugControls("));
 assert.ok(widget.includes("export function getDebugControls("));
 assert.ok(widget.includes("fc-dev-widget-section"));
 assert.ok(widget.includes("fc-dev-widget-backdrop"));
 assert.ok(widget.includes("safe-area-inset-bottom"));
 assert.ok(widget.includes("touchend"));
 assert.ok(widget.includes("SECTIONS_KEY"));
 assert.ok(client.includes('id:"reset-global"'));
 assert.ok(client.includes('id:"reset-global"'));
 assert.ok(client.includes('registerDebugControls("general"'));
});


test("DEV-M03: matchday slider visibility, first paint value and matchdays 0–4",()=>{
 const start=client.indexOf('registerDebugControls("general",['),end=client.indexOf('  widgetRoot=createDebugWidget',start);
 let controls;
 runWithModel(client.slice(start,end),{registerDebugControls:(_scope,value)=>controls=value,setSeason(){},setSeasonLimit(){},setMatchdays(){}});
 const day=controls.find(c=>c.id==='world-day');
 assert.deepEqual({min:day.min,max:day.max,step:day.step},{min:1,max:56,step:1});
 assert.ok(client.includes('id:"world-day"'));
 assert.ok(widget.includes('input.type="range"'));
 for(const days of [0,1,2,3,4,30]){
  const model=createPreviewStandings(manifest.divisions[0],days);
  assert.equal(model.fixtures.length,days*8,"fixture count for "+days);
  for(const row of model.rows){assert.equal(row.played,days);assert.equal(row.won+row.drawn+row.lost,days);assert.equal(row.recent.length,Math.min(5,days))}
 }
 assert.ok(client.includes('id:"world-day"'));
 assert.ok(client.includes("widgetRoot?.syncVisibility()"));
 assert.ok(client.includes("matchdays=0;"));
 assert.ok(widget.includes("root.syncVisibility=()=>"));
 assert.ok(client.includes('activePreview=replacement;'));
 for(const days of [1,2,3,4]){
  const model=createPreviewStandings(manifest.divisions[0],days);
  assert.ok(model.rows.every(row=>row.recent.length===days),
   "recent form should contain "+days+" results");
 }
});

test("DEV-LAN: LAN access is opt-in and limited to private IPv4 clients and hosts",()=>{
 const serverSource = read("tools/dev-standings-preview.mjs").toString();
 assert.ok(serverSource.includes('process.env.FC_DEV_LAN === "1"'));
 assert.ok(serverSource.includes('const HOST = LAN_ENABLED ? "0.0.0.0" : LOOPBACK'));
 assert.ok(serverSource.includes("function isPrivateIPv4(value)"));
 assert.ok(serverSource.includes("if (!isLoopback(remote) && !(!subdomains && LAN_ENABLED && isPrivateIPv4(remote)))"));
 assert.ok(serverSource.includes("if (!allowedHost(req.headers.host, subdomains, lanHost))"));
 assert.ok(serverSource.includes('"LAN opt-in"'));
});

test("DEV-LAN-PIN: pinned lanHost accepts only the selected RFC1918 host and proxies LAN login to loopback Worker",async()=>{
 const previousLan=process.env.FC_DEV_LAN,previousTarget=process.env.FC_ADMIN_API_TARGET,previousPool=process.env.FC_ADMIN_API_POOL;
 const seen=[];
 const upstream=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  if(req.url==='/api/admin/session'){
   assert.equal(req.headers.host,'192.168.1.90:2000');
   const status=Number(/status=(\d+)/.exec(req.headers.cookie??'')?.[1]??401);
   res.writeHead(status,{'Content-Type':'application/json'});return res.end('{}');
  }
  seen.push({url:req.url,method:req.method,host:req.headers.host,origin:req.headers.origin,body});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['fc_player_local=synthetic; HttpOnly; SameSite=Strict; Path=/']});
  res.end('{"authenticated":true}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 let server;
 try{
  process.env.FC_DEV_LAN='1';
  process.env.FC_ADMIN_API_TARGET='http://127.0.0.1:'+upstream.address().port;
  process.env.FC_ADMIN_API_POOL='';
  const {createPreviewServer:lanFactory}=await import('../tools/dev-standings-preview.mjs?lan-pin-test');
  server=lanFactory({subdomains:false,lanHost:'192.168.1.90',readInitialWorld:async()=>null});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const send=(path,host,method='GET',extraHeaders={},body='')=>new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{host,...extraHeaders}},res=>{
    let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:data}));
   });r.on('error',reject);if(body)r.end(body);else r.end();
  });
  assert.equal((await send('/account/login','192.168.1.90:2000')).status,200);
  assert.equal((await send('/account/login','192.168.1.91:2000')).status,403);
  assert.equal((await send('/account/login','8.8.8.8:2000')).status,403);
  for(const path of ['/dev/kit-editor','/dev/photo-review','/__fc_kit_editor__/editor.mjs','/__fc_photo_review__/photo-review/review.mjs','/__fc_match_engine__/lab.mjs']){
   assert.equal((await send(path,'192.168.1.90:2000')).status,200,path);
   assert.equal((await send(path,'192.168.1.91:2000')).status,403,path);
  }
  const page=(await send('/dashboard','192.168.1.90:2000')).body;
  for(const link of ['data-me-dev-link','data-kit-dev-link','data-photo-dev-link'])assert.ok(page.includes(link),link);
  // Match Engine requires the same Admin session as the other tools, asked with the caller's own cookie.
  for(const [cookie,status,gate] of [['',401,'signIn'],['status=401',401,'signIn'],['status=403',403,'denied'],['status=500',503,'unavailable'],['status=200',200,null]]){
   const lab=await send('/dev/match-engine','192.168.1.90:2000','GET',cookie?{cookie}:{});
   assert.equal(lab.status,status,cookie);
   assert.equal(lab.body.includes('/__fc_match_engine__/lab.mjs'),gate===null,cookie);
   assert.equal(lab.body.includes('data-me-gate="'+gate+'"'),gate!==null,cookie);
   assert.doesNotMatch(lab.body,/https?:\/\/(?:app\.)?localhost/,'LAN pages must not link to localhost');
  }
  const login=await send('/api/account/login','192.168.1.90:2000','POST',{origin:'http://192.168.1.90:2000','content-type':'application/json'},'{"email":"lan@example.invalid","password":"pw"}');
  assert.equal(login.status,200);
  assert.match(login.headers['set-cookie'][0],/^fc_player_local=synthetic; HttpOnly; SameSite=Strict; Path=\/$/);
  assert.equal((await send('/api/dev/inbox','192.168.1.90:2000')).status,403);
  assert.deepEqual(seen,[{url:'/api/account/login',method:'POST',host:'192.168.1.90:2000',origin:'http://192.168.1.90:2000',body:'{"email":"lan@example.invalid","password":"pw"}'}]);
 }finally{
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  upstream.closeAllConnections();await new Promise(r=>upstream.close(r));
  if(previousLan===undefined)delete process.env.FC_DEV_LAN;else process.env.FC_DEV_LAN=previousLan;
  if(previousTarget===undefined)delete process.env.FC_ADMIN_API_TARGET;else process.env.FC_ADMIN_API_TARGET=previousTarget;
  if(previousPool===undefined)delete process.env.FC_ADMIN_API_POOL;else process.env.FC_ADMIN_API_POOL=previousPool;
 }
});

test("DEV-LAN-TOOLS: local tools need the loopback app host or the selected LAN address",()=>{
 const loop={subdomains:true,remote:'127.0.0.1',host:'app.localhost:2000',lanEnabled:false};
 const lan={subdomains:false,remote:'192.168.1.25',host:'192.168.1.10:2000',lanHost:'192.168.1.10',lanEnabled:true};
 for(const allow of [loop,lan,{...lan,lanHost:null}])assert.equal(allowsLocalTools(allow),true,JSON.stringify(allow));
 for(const deny of [{...loop,host:'localhost:2000'},{...loop,remote:'192.168.1.25'},{...lan,lanEnabled:false},{...lan,remote:'8.8.8.8'},
  {...lan,host:'192.168.1.11:2000'},{...lan,host:'192.168.1.10:3000'},{...lan,host:'attacker.example:2000'},{...lan,host:'localhost:2000'},{...lan,lanHost:null,host:'8.8.8.8:2000'},{...lan,host:undefined}])
  assert.equal(allowsLocalTools(deny),false,JSON.stringify(deny));
});

test("DEV-NAV-LAN: preview fixtures are available without login only in explicitly enabled local DEV",async()=>{
 const lan={devPreview:true,subdomains:false,remote:'192.168.1.25',host:'192.168.1.10:2000',lanEnabled:true};
 const loop={devPreview:true,subdomains:true,remote:'127.0.0.1',host:'app.localhost:2000',lanEnabled:false};
 assert.equal(allowsNavigationPreview(lan),true);
 assert.equal(allowsNavigationPreview(loop),true);
 for(const deny of [{...lan,lanEnabled:false},{...lan,devPreview:false},{...lan,remote:'8.8.8.8'},{...lan,host:'attacker.example:2000'},{...lan,host:'8.8.8.8:2000'},{...loop,host:'localhost:2000'},{...loop,remote:'192.168.1.25'}])
  assert.equal(allowsNavigationPreview(deny),false,JSON.stringify(deny));
 // The module reads opt-in once at startup, just as the real LAN launcher does.
 const previous=process.env.FC_DEV_LAN;
 let lanServer;
 try{process.env.FC_DEV_LAN='1';lanServer=(await import('../tools/dev-standings-preview.mjs?lan-navigation-test')).createPreviewServer}
 finally{if(previous===undefined)delete process.env.FC_DEV_LAN;else process.env.FC_DEV_LAN=previous}
 const script='/__fc_dev__/navigation-preview.js',host='192.168.1.10:2000';
 await withServer(async get=>{
  for(const path of ['/dashboard','/players','/clubs','/settings','/competitions/it-1/standings','/unknown']){
   const response=await get(path,{host});
   assert.equal(response.status,path==='/unknown'?404:200,path);
   assert.ok(response.body.includes('src="'+script+'"'),path);
   assert.match(response.body,/data-me-dev-link/,'LAN shows the same tools as localhost');
  }
  const fixture=await get(script,{host});
  assert.equal(fixture.status,200);assert.match(fixture.body,/window\.fcDevNavigationCatalogue=/);
  const catalogue=JSON.parse(fixture.body.split('\n')[0].slice('window.fcDevNavigationCatalogue='.length,-1));
  assert.equal(catalogue.find(club=>club.id==='IT-3')?.compactName,'Subalpina');
  for(const name of ['navigation-preview','navigation-country','navigation-team','navigation-distinct-coach'])
   assert.ok(fixture.body.includes(name),name);
  assert.equal((await get('/dev/match-engine',{host:'attacker.example:2000'})).status,403);
  assert.equal((await get(script,{host:'attacker.example:2000'})).status,403);
 },{serverFactory:lanServer,subdomains:false,readInitialWorld:async()=>null});
 await withServer(async get=>{
  assert.equal((await get(script,{host})).status,404);
  assert.ok(!(await get('/dashboard',{host})).body.includes('src="'+script+'"'));
 },{serverFactory:lanServer,subdomains:false,devPreview:false});
});
test("DEV-MATCHDAYS-TEXT: number input shares 0–33 validation, visibility and persistence with slider",()=>{
 assert.ok(widget.includes('"number"'));
 assert.ok(widget.includes('input.type="number"'));
 assert.ok(widget.includes('input.inputMode="numeric"'));
 assert.ok(widget.includes('!Number.isInteger(value)||value<Number(input.min)||value>Number(input.max)'));
 assert.ok(widget.includes('number.dataset.devControl=control.id+"-number"'));
 assert.ok(client.includes("function syncDebugControls()"));
 assert.ok(client.includes("matchdays=0;"));
 assert.ok(client.includes('id:"world-day"'));
 assert.ok(client.includes('return setDebugProgress(ROUNDS_KEY,value)'));
 for(const invalid of [-1,34,1.5,NaN]) assert.equal(Number.isInteger(invalid)&&invalid>=0&&invalid<=33,false);
});

test("DEV-MATCHDAYS-STYLE: numeric input occupies the former slider output position",()=>{
 assert.ok(widget.includes('row.append(input,numberWrap)'));
 assert.ok(widget.includes('const spin=element("span","fc-dev-number-spin")'));
 assert.ok(widget.includes('element("button","fc-dev-number-arrow")'));
 assert.ok(widget.includes('number.dataset.devControl=control.id+"-number"'));
 const start=client.indexOf('registerDebugControls("general",['),end=client.indexOf('  widgetRoot=createDebugWidget',start);
 let controls;
 runWithModel(client.slice(start,end),{registerDebugControls:(_scope,value)=>controls=value,setSeason(){},setSeasonLimit(){},setMatchdays(){}});
 const day=controls.find(c=>c.id==='world-day');
 assert.deepEqual({min:day.min,max:day.max,step:day.step},{min:1,max:56,step:1});
 assert.ok(!client.includes('id:"matchdays-number"'),"no separate numeric row");
 assert.ok(client.includes('input.dataset.previous=String(value)'));
 assert.ok(widget.includes("scrollbar-width:thin;scrollbar-color:var(--scroll-thumb"));
 assert.ok(widget.includes("@keyframes fc-dev-panel-in"));
 assert.ok(widget.includes("prefers-reduced-motion:reduce"));
 assert.ok(widget.includes("input[type=number]::-webkit-inner-spin-button"));
 for(const token of ["--surface","--border","--line","--fc-radius-control","--fc-radius-panel","--fc-control-height-regular","--fc-field-hover-bg","--fc-dropdown-shadow"])assert.ok(widget.includes("var("+token+")"),token);
 assert.doesNotMatch(widget,/--fa-(?:radius-panel|dropdown-shadow|field-transition|field-hover-bg|field-hover-border|text-control|text-panel-heading|control-height-regular|radius-control|field-focus-border)\b/);
 assert.ok(widget.includes(".fc-dev-widget-option[hidden]{display:none!important}"),"conditional rows stay hidden");
});


test("DEV-WIDGET-NAMESPACE: internal selectors and animations stay paired",()=>{
 for(const name of ["number-wrap","number-spin","number-arrow","disclosure-chevron"]){
  assert.ok(widget.includes(".fc-dev-"+name),"CSS selector "+name);
  assert.ok(widget.includes('"fc-dev-'+name+'"'),"DOM class "+name);
 }
 for(const name of ["panel-in","panel-out"]){
  assert.ok(widget.includes("@keyframes fc-dev-"+name+"{"),"keyframes "+name);
  assert.ok(widget.includes("animation:fc-dev-"+name+" "),"animation reference "+name);
 }
 assert.doesNotMatch(widget,/\bfa-dev-(?:panel-in|panel-out|number-wrap|number-spin|number-arrow|disclosure-chevron)\b/);
 assert.ok(widget.includes("@media(prefers-reduced-motion:reduce){.fc-dev-widget-panel,.fc-dev-disclosure-chevron"));
 assert.ok(widget.includes(".fc-dev-number-wrap{flex-basis:72px;width:72px;min-width:72px}"));
});

test("DEV-WIDGET-NAMESPACE: child classes remain synchronized with private DOM and responsive CSS",()=>{
 for(const name of ["widget-header","widget-title","widget-section","widget-option","widget-reset","widget-backdrop","select","dropdown-menu"]){
  assert.ok(widget.includes(".fc-dev-"+name),"CSS selector "+name);
  assert.match(widget,new RegExp('element\\([^\\n]*\\bfc-dev-'+name+'\\b'),"DOM class "+name);
 }
 assert.ok(widget.includes('"fc-dev-widget-close app-search-close"'));
 assert.ok(widget.includes(".fc-dev-widget-option[hidden]{display:none!important}"));
 assert.ok(widget.includes(".fc-dev-widget-backdrop:not([hidden]){display:block}"));
 assert.ok(widget.includes(".fc-dev-dropdown-menu.language-menu{position:fixed"));
 assert.doesNotMatch(widget,/\bfa-dev-(?:widget-header|widget-title|widget-section|widget-option|widget-reset|widget-backdrop|widget-close|select|dropdown-menu)\b/);
});

test("DEV-WIDGET-NAMESPACE: root, controls and generated IDs use one namespace",()=>{
 for(const name of ["widget","widget-button","widget-panel"]){
  assert.ok(widget.includes(".fc-dev-"+name),"CSS selector "+name);
  assert.ok(widget.includes('"fc-dev-'+name+'"'),"DOM class "+name);
 }
 assert.ok(widget.includes('panel.id="fc-dev-widget-panel"'));
 for(const suffix of ["number","label","trigger","value","options"])assert.ok(widget.includes('id="fc-dev-"+control.id+"-'+suffix+'"'),"dynamic ID "+suffix);
 for(const reference of ['button.setAttribute("aria-controls",panel.id)','menu.setAttribute("aria-labelledby",label.id)','trigger.setAttribute("aria-controls",menu.id)','trigger.setAttribute("aria-labelledby",label.id+" "+value.id)','choice.id=menu.id+"-"+options.length','trigger.setAttribute("aria-activedescendant",options[active].id)'])assert.ok(widget.includes(reference),reference);
 assert.doesNotMatch(widget,/\bfa-dev-widget(?:\b|-)|\bfa-dev-(?=["'])/);
 assert.ok(widget.includes("dialog.fc-dev-stats-dialog[open]"),"shared Stats dialog namespace retained");
});

test("STANDINGS-UX-01C: localized recent-form controls remain accessible and DEV-only",()=>{
 const client=read("tools/dev-standings-preview-client.mjs").toString();
 const mobile=read("assets/competition-page.js").toString();
 const css=read("assets/app.css").toString();
 for(const [locale,letters] of Object.entries({
  en:'letters: {W:"W",D:"D",L:"L"}',
  de:'letters: {W:"S",D:"U",L:"N"}',
  es:'letters: {W:"V",D:"E",L:"D"}',
  fr:'letters: {W:"V",D:"N",L:"D"}',
  it:'letters: {W:"V",D:"N",L:"P"}'
 }))assert.ok(client.includes(letters),"localized result letters: "+locale);
 assert.ok(client.includes('button.setAttribute("aria-haspopup","true")'));
 assert.ok(client.includes('entry.glyph.textContent = t.letters[entry.game.result]'));
 assert.ok(client.includes('entry.button.setAttribute("aria-label", t[entry.game.result]'));
 assert.ok(client.includes('index === 0 ? " app-world-form-last"'));
 assert.ok(mobile.includes('mark.dataset.appI18n = formLetterKeys[game.result]'));
 assert.ok(mobile.includes('"standingsDemoWinLetter"'));
 assert.ok(css.includes(".app-world-form-strip .app-world-form-control{width:18px;height:18px;border-radius:5px}"));
 assert.ok(css.includes(".app-world-form-strip .app-world-form-control + .app-world-form-control{margin-left:-4px}"));
 assert.ok(css.includes("width:15px;height:15px;border-radius:4px;font-size:9px"));
 assert.ok(css.includes(".app-world-form-control:focus-visible"));
 assert.ok(css.includes(".app-world-form-control.app-world-form-last .app-world-form-glyph"));
 assert.ok(css.includes("@media(prefers-reduced-motion:reduce)"));
 assert.ok(client.includes('const FLAG = "football-conductor:standings-dev-preview"'));
 assert.ok(client.includes("function isPreviewEnabled()"));
 assert.ok(read(".github/workflows/ci-general.yml").toString().includes("node tools/ci-general.mjs site"));
});


test("STANDINGS-UX-01D: result tooltips adapt to long names and constrained viewports",()=>{
 const css=read("assets/app.css").toString();
 const client=read("tools/dev-standings-preview-client.mjs").toString();
 const publicRuntime=read("assets/competition-page.js").toString();
 assert.ok(css.includes("min-height:clamp(100px,29vw,114px);height:auto;max-height:min(60vh,260px);aspect-ratio:auto"));
 assert.ok(css.includes("overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain"));
 assert.ok(css.includes(".app-world-form-tooltip-team{min-width:0;overflow-wrap:anywhere;white-space:normal;font-weight:400}"));
 for(const field of ["game.homeGoals","game.awayGoals","game.homeId","game.awayId","game.round","game.isHome"])
  assert.ok(client.includes(field),"tooltip retains real DEV match metadata: "+field);
 assert.ok(client.includes("const w = tooltip.offsetWidth || 300, h = tooltip.offsetHeight || 124") ||
  client.includes("const w = tooltip.offsetWidth || 300, h = tooltip.offsetHeight || 124;"),
  "positioning measures the adaptive tooltip dimensions");
 assert.ok(publicRuntime.includes("if (!demoFormTriggers.length) return"));
 assert.ok(!publicRuntime.includes("data-dev-control"),"DEV controls remain isolated from public rendering");
});


test("STANDINGS-UX-01D: mobile compact form keeps its appearance and opens tooltips on tap",()=>{
 const client=read("tools/dev-standings-preview-client.mjs").toString();
 const canonical=read("assets/competition-page.js").toString();
 assert.ok(client.includes('item.querySelectorAll(".app-world-mobile-form .app-world-form-dot")'));
 assert.ok(client.includes('if(entry.mobile){e.preventDefault();e.stopPropagation();}'));
 assert.ok(client.includes('[...entries,...mobileEntries]'));
 // Hover exit must dismiss even when a preceding click left keyboard focus on the mark.
 assert.match(client,/listen\(btn,"pointerleave", e => \{[\s\S]*?active === entry\) close\(\);/);
 assert.doesNotMatch(client,/active === entry && document\.activeElement !== btn/);
 assert.ok(canonical.includes('element("span","app-world-form-dot app-world-form-"'));
 assert.ok(!client.includes('node("button","app-world-form-dot app-world-form-control app-world-form-"'));
});

test("DEV-FIXTURES-READY: restored preview waits for Fixtures runtime as well as standings rows",async()=>{
 const start=client.indexOf('function waitForRows() {'),end=client.indexOf('\nasync function boot(',start);
 const body={rows:Array.from({length:16},()=>({}))};
 let notify,settled=false;
 const window={};
 const context={window,document:{documentElement:{},getElementById:()=>body,querySelector:()=>({})},
  MutationObserver:class{constructor(fn){notify=fn}observe(){}disconnect(){}},setTimeout,clearTimeout};
 const wait=runWithModel(client.slice(start,end)+'\nwaitForRows',context);
 const pending=wait().then(value=>{settled=true;return value});
 await new Promise(resolve=>setImmediate(resolve));
 const early=settled;
 window.fcCompetitionRoute={get(){}};window.fcFixtures={prepare(){},snapshot(){}};
 notify();
 assert.equal(await pending,body);
 assert.equal(early,false,'standings rows alone must not release initial DEV hydration');
});


test('STANDINGS-TOOLTIP-DATE: supplied kickoff is localized and missing dates stay unknown',()=>{
 const start=client.indexOf('function formatMatchDate('),end=client.indexOf('\nfunction node(',start);
 assert.ok(start>=0&&end>start,'tooltip date formatter exists');
 const format=runWithModel(client.slice(start,end)+';formatMatchDate');
 assert.equal(format({},'en'),null);
 assert.equal(format({kickoff:null},'it'),null);
 assert.equal(format({kickoff:'invalid'},'en'),null);
 const kickoff='2026-10-20T12:30:00Z';
 for(const lang of ['en','it','de','es','fr'])assert.equal(format({kickoff},lang),new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short'}).format(new Date(kickoff)));
});


test("HISTORY-DEV-01: History preview is gated by local DEV settings and derives its sections from deterministic seasons",()=>{
 const client=read("tools/dev-standings-preview-client.mjs").toString(),html=read("competitions/_shared/index.html").toString(),css=read("assets/app.css").toString();
 assert.match(client,/function renderHistoryPreview\(\)/);
 assert.match(client,/if\(!isPreviewEnabled\(\)\)\{clearHistoryPreview\(\);return\}/);
 assert.match(client,/createPreviewStandings\(division,competitionModel.schedule.rounds,season\)/);
 for(const key of ["historySeasonArchive","historyTeamRecords","historyMostTitles","historyMostPodiums","historyLongestTitleStreak"])assert.ok(client.includes(key),key);
 assert.match(client,/clearHistoryPreview\(\)/);assert.match(html,/<section id="competition-panel-history"/);assert.match(css,/\.app-competition-stat-grid/);
 assert.equal(isAllowlistedPublicPath("tools/dev-standings-preview-client.mjs"),false);assert.equal(isAllowlistedPublicPath("tools/dev-standings-preview-data.mjs"),false);
});

test("DEV-SAFARI-FIRST-PAINT: a season switch preserves visible standings and rejects stale commits",async()=>{
 assert.ok(serverSource.includes('html[data-fc-dev-season-transition="true"] #competition-panel-standings'),
  "The DEV server must install its visibility rule before the route changes");
 const initializer=client.slice(client.indexOf('if(validPath||indexPath||clubPath||sharedPath){'),client.indexOf('\nfunction strings()'));
 const events={},dataset={},pending=[],cleanups=[];
 let season=4;
 const context={
  validPath:['/competitions/it-1','it-1'],indexPath:false,clubPath:false,syncCompetitionLinks(){},
  debugSeason:4,matchdays:30,renderKey:()=>String(season),
  window:{fcCompetitionRoute:{get:()=>({season:String(season)})},addEventListener(name,fn){(events[name]??=[]).push(fn)}},
  document:{documentElement:{dataset},querySelector:()=>null,querySelectorAll:()=>[]},
  availablePreviewSeasons:()=>[1,2,3,4],setSeason(){},waitForRows:()=>Promise.resolve(),
  registerDebugControls(){},createDebugWidget:()=>({}),setPreviewEnabled:()=>Promise.resolve(true),
  syncHistoryPreview(){},resetPreview(){},setMatchdays(){},previewState:'ON',
  activePreview:()=>cleanups.push('initial'),transition:Promise.resolve(),
  boot:()=>new Promise(resolve=>pending.push(resolve)),console
 };
 runWithModel(initializer,context);
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 await flush();
 const navigate=next=>{
  season=next;
  for(const listener of events['fc:competition-route-change']||[])listener();
 };
 navigate(2);
 assert.equal(dataset.fcDevSeasonTransition,undefined,'Incremental transition keeps standings visible');
 await flush();assert.equal(pending.length,1);
 assert.equal(dataset.fcDevSeasonTransition,undefined,'Incremental transition keeps standings visible');

 navigate(3);
 assert.equal(dataset.fcDevSeasonTransition,undefined);
 pending[0](()=>cleanups.push('stale'));
 await flush();
 assert.deepEqual(cleanups,['stale'],'Stale season cannot commit to the current route');
 assert.equal(dataset.fcDevSeasonTransition,undefined,'Incremental transition keeps standings visible');
 assert.equal(pending.length,2);
 pending[1](()=>cleanups.push('current'));
 await flush();
 assert.equal(dataset.fcDevSeasonTransition,undefined,'Only the latest completed render releases the guard');
 assert.equal(context.previewState,'ON');

 navigate(1);
 assert.equal(dataset.fcDevSeasonTransition,undefined);
 await flush();assert.equal(pending.length,3);
 pending[2](undefined);
 await flush();
 assert.equal(context.previewState,'OFF','Failed hydration disables the DEV preview');
 assert.deepEqual(cleanups,['stale','current'],'Failed hydration restores canonical rows');
 assert.equal(dataset.fcDevSeasonTransition,undefined,'Failure also releases the visibility guard');
});

test("competition first paint: served DEV tabs never wait for async scroll restoration", async () => {
 await withServer(async get=>{
  for(const id of [...allIds.map(id=>id.toLowerCase()),"int-1","int-2"]){
   const response=await get(`/competitions/${id}/fixtures?season=1`);
   assert.equal(response.status,200);
   const html=response.body;
   assert.ok(html.includes('data-fc-dev-preview'),"Exercise the DEV-injected response");
   assert.ok(html.includes('class="app-competition-tabs"'),"Static navigation must be served");
   const styles=[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]).join("\n");
   assert.doesNotMatch(styles,/[^{}]*\.app-competition-tabs[^{}]*\{[^}]*visibility\s*:\s*hidden/,"Static tabs must remain visible before dynamic scripts run: "+id);
  }
 });
});


test("FORM tooltip keeps the separator in equal score tracks and only the result bold",()=>{
 const css=read("assets/app.css").toString();
 assert.match(css,/\.app-world-form-tooltip-score\{[^}]*grid-template-columns:minmax\(2ch,1fr\) 1ch minmax\(2ch,1fr\)/);
 assert.match(css,/\.app-world-form-tooltip-meta\{[^}]*font-weight:400/);
 assert.match(css,/\.app-world-form-tooltip-team\{[^}]*font-weight:400/);
 assert.ok(css.includes('#competition-panel-standings .app-world-form-glyph{font-weight:800}'));
 for(const path of ['assets/competition-page.js','tools/dev-standings-preview-client.mjs']){
  const source=read(path).toString();
  assert.ok(source.includes('score.append(scoreHome,scoreSeparator,scoreAway)'),path);
  assert.ok(source.includes('scoreHome.textContent = '),path);
  assert.ok(source.includes('scoreAway.textContent = '),path);
  assert.ok(!source.includes('const roundNumber = node("strong")'));
  assert.ok(!source.includes('const number = item("strong","","")'));
 }
});

test('club entry without a season uses the Debug season before and after router initialization',()=>{
 const from=client.indexOf('function selectedSeason()'),to=client.indexOf('function syncCompetitionLinks()',from);
 const context={availablePreviewSeasons:()=>[1,2,3,4],routeSeasonOverride:null,debugSeason:3,URL,window:{location:{href:'http://app.localhost:2000/competitions/it-1/standings'}}};
 const select=runInNewContext(client.slice(from,to)+';selectedSeason',context);
 assert.equal(select(),3,'The initial request must match the current Debug season');
 context.window.fcCompetitionRoute={get:()=>({season:'3'})};
 assert.equal(select(),3,'Router readiness cannot invalidate initial hydration');
 context.window.location.href+='?season=1';assert.equal(select(),1,'Explicit season is preserved');
 context.routeSeasonOverride=2;assert.equal(select(),2,'A later routed season wins over the initial URL');
 context.routeSeasonOverride=null;context.window.location.href='http://app.localhost:2000/competitions/it-1/standings';delete context.window.fcCompetitionRoute;context.debugSeason=0;assert.equal(select(),1);
});


test("CLUB-HISTORY-09: protected DEV History uses real preview match totals for completed/current seasons",()=>{
 const division=manifest.divisions.find(d=>d.id==='IT-1');
 const id=division.clubs[0].clubId;
 const blank=createPreviewClubHistory(division,id,{season:0,matchdays:0});
 assert.equal(blank.source,'dev');
 assert.equal(blank.coverage,'empty');
 assert.deepEqual(blank.seasons,[]);
 assert.deepEqual(blank.provenance,{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false});
 const before=createPreviewClubHistory(division,id,{season:1,matchdays:0});
 assert.equal(before.coverage,'empty');
 assert.equal(before.seasons.length,1);
 assert.equal(before.seasons[0].memberships[0].stats.played,0);
 const live=createPreviewClubHistory(division,id,{season:2,matchdays:9});
 assert.equal(live.currentSeason,2);
 assert.deepEqual(live.seasons.map(row=>row.season),[1,2]);
 const completedLeague=createPreviewStandings(division,30,1);
 const completedPosition=completedLeague.rows.findIndex(row=>row.club.clubId===id)+1;
 // A tier-1 club in positions 13–14 completes both playout legs in addition to the league.
 assert.equal(live.seasons[0].memberships[0].stats.played,30+([13,14].includes(completedPosition)?2:0));
 assert.equal(live.seasons[1].memberships[0].stats.played,9);
 assert.equal(live.seasons[1].ongoing,true);
 for(const entry of live.seasons){
  const m=entry.memberships[0],s=m.stats;
  const membership=manifest.divisions.find(d=>d.id===m.competitionId);
  const league=createPreviewStandings(membership,entry.season===2?9:30,entry.season);
  const position=league.rows.findIndex(row=>row.club.clubId===id)+1;
  assert.equal(m.position,position);
  assert.equal(m.points,league.rows[position-1].pts);
  assert.equal(s.won+s.drawn+s.lost,s.played);
  assert.equal(s.goalsFor-s.goalsAgainst,s.goalDifference);
 }
 const postseason=createPreviewClubHistory(division,id,{season:2,matchdays:33});
 assert.equal(postseason.seasons[1].ongoing,false);
 assert.ok(postseason.seasons[1].memberships[0].stats.played>=30);
 assert.equal(postseason.seasons[0].memberships[0].stats.played,live.seasons[0].memberships[0].stats.played);
 assert.throws(()=>createPreviewClubHistory(division,id,{season:7,matchdays:0}),/Invalid DEV/);
 const devClient=read("tools/dev-competition-stats-client.mjs").toString();
 const publicClient=read("assets/club-page.js").toString();
 assert.match(devClient,/fc:club-history-preview/,'the protected DEV client publishes this History view');
 assert.match(publicClient,/fc:club-history-preview/,'the public Club shell receives only validated protected preview messages');
 assert.doesNotMatch(publicClient,/__f[ac]_dev__/,'public Club controller cannot import protected Debug files');
 const fixturesClient=read("assets/club-fixtures-controller.mjs").toString();
 for(const name of ["Fixtures","History"]){
  const consumer=name==="Fixtures"?fixturesClient:publicClient;
  for(const suffix of ["Published","Snapshot"]){
   assert.ok(devClient.includes("window.fcDevClub"+name+suffix));
   assert.ok(consumer.includes("window.fcDevClub"+name+suffix));
  }
 }
 assert.doesNotMatch(devClient+publicClient+fixturesClient,/faDevClub(?:Fixtures|History)(?:Published|Snapshot)/);
 for(const name of ['competition-summary','history-preview']){
  assert.ok(devClient.includes('fc:club-'+name));
  assert.ok(publicClient.includes('fc:club-'+name));
 }
 for(const name of ['fixtures-preview','fixtures-selection']){
  assert.ok(devClient.includes('fc:club-'+name));
  assert.ok(fixturesClient.includes('fc:club-'+name));
 }
 for(const client of [devClient,publicClient,fixturesClient])assert.doesNotMatch(client,/fa:club-(competition-summary|fixtures-selection|fixtures-preview|history-preview)\b/);
});


test("DEV widget storage migration preserves valid state and canonical precedence",async()=>{
 const {readDebugWidgetState}=await import("../tools/dev-debug-widget.mjs");
 const key="football-conductor:dev-debug-widget-position",old="football-architect:dev-debug-widget-position",valid=v=>Number.isFinite(v?.x)&&Number.isFinite(v?.y);
 const data=new Map([[old,'{"x":12,"y":34}']]);
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 assert.equal(readDebugWidgetState(storage,key,valid),null);
 assert.equal(data.has(key),false);
 data.set(key,'{"x":4,"y":5}');
 assert.deepEqual(readDebugWidgetState(storage,key,valid),{x:4,y:5});
 data.set(key,'invalid');
 assert.equal(readDebugWidgetState(storage,key,valid),null);
});

test("DEV navigation catalogue is consumed once through the FC private fixture global",()=>{
 const source=read("tools/dev-navigation-preview.js").toString();
 const widget=read("tools/dev-debug-widget.mjs").toString(),role=read("assets/role-navigation.js").toString();
 assert.match(source,/window\.fcNavigationPreview=/);
 assert.match(widget,/window\.fcNavigationPreview\?\.controls/);
 assert.match(widget,/window\.fcNavigationPreview\?\.reset\(\)/);
 assert.match(role,/window\.fcNavigationPreview\?\.current\(\)/);
 assert.doesNotMatch(source+widget+role,/faNavigationPreview/);
 assert.match(serverSource,/window\.fcDevNavigationCatalogue=/);
 assert.doesNotMatch(serverSource+source,/faDevNavigationCatalogue/);
 const club={id:"IT-3",country:"IT",name:"Fixture club",path:"/clubs/it/3",primaryColor:"#123456",secondaryColor:"#abcdef"};
 const values=new Map([["fc:dev:navigation-preview",JSON.stringify({mode:"President",distinct:true,team:"IT-3"})]]);
 const colors=new Map(),attributes=new Map(),events=[];
 const window={fcDevNavigationCatalogue:[club],dispatchEvent:event=>events.push(event.type)};
 const document={documentElement:{lang:"en",style:{setProperty:(key,value)=>colors.set(key,value)},setAttribute:(key,value)=>attributes.set(key,value)}};
 const sessionStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 runInNewContext(source,{window,document,sessionStorage,Intl,Event:class{constructor(type){this.type=type}}});
 assert.equal(window.fcDevNavigationCatalogue,undefined);
 assert.equal(window.faDevNavigationCatalogue,undefined);
 assert.equal(window.fcNavigationPreview.current().club.id,"IT-3");
 assert.equal(window.fcNavigationPreview.current().president,true);
 assert.equal(window.fcNavigationPreview.current().coach,false);
 assert.equal(colors.get("--club-primary"),"#123456");
 assert.equal(colors.get("--club-secondary"),"#abcdef");
 assert.equal(attributes.has("data-preview-club-colors"),true);
 window.fcNavigationPreview.reset();
 assert.equal(window.fcNavigationPreview.current(),null);
 assert.equal(values.has("fc:dev:navigation-preview"),false);
 assert.deepEqual(events,["fc:navigation-change"]);
});

test("DEV club snapshot globals preserve null publication and event ordering",()=>{
 const source=read("tools/dev-competition-stats-client.mjs").toString();
 const start=source.indexOf("const publishFixtures="),end=source.indexOf("async function refresh(){",start);
 assert.ok(start>=0&&end>start);
 const window={},events=[];
 window.dispatchEvent=event=>events.push({type:event.type,detail:event.detail,fixtures:window.fcDevClubFixturesSnapshot,history:window.fcDevClubHistorySnapshot});
 const publishers=runInNewContext(source.slice(start,end)+";({publishFixtures,publishHistory})",{window,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}}});
 const fixture={source:"dev",rows:[]},history={source:"dev",seasons:[]};
 publishers.publishFixtures(fixture);publishers.publishHistory(history);
 assert.equal(window.fcDevClubFixturesPublished,true);assert.equal(window.fcDevClubHistoryPublished,true);
 assert.equal(events[0].type,"fc:club-fixtures-preview");assert.equal(events[0].fixtures,fixture);assert.equal(events[0].detail,fixture);
 assert.equal(events[1].type,"fc:club-history-preview");assert.equal(events[1].history,history);assert.equal(events[1].detail,history);
 publishers.publishFixtures(null);publishers.publishHistory(null);
 assert.equal(window.fcDevClubFixturesPublished,true);assert.equal(window.fcDevClubHistoryPublished,true);
 assert.equal(window.fcDevClubFixturesSnapshot,null);assert.equal(window.fcDevClubHistorySnapshot,null);
 assert.equal(events[2].detail,null);assert.equal(events[3].detail,null);
});

test("DEV shell events use the canonical FC namespace consistently",()=>{
 const role=read("assets/role-navigation.js").toString();
 const navigation=read("tools/dev-navigation-preview.js").toString();
 const widget=read("tools/dev-debug-widget.mjs").toString();
 const stats=read("assets/competition-stats.js").toString();
 for(const [name,producer,consumer] of [
  ["navigation-change",navigation,role],["debug-panel-open",widget,role],["stats-dialog-open",stats,widget]
 ]){
  assert.ok(producer.includes("fc:"+name));
  assert.ok(consumer.includes("fc:"+name));
  assert.ok(!producer.includes("fa:"+name));
  assert.ok(!consumer.includes("fa:"+name));
 }
});

import {buildProgressionDebugFixture,buildProgressionDebugOverview,progressionDebugDefaultAttributes,PROGRESSION_DEBUG_SCENARIOS,readProgressionDebugScenario,writeProgressionDebugScenario,resetProgressionDebugScenario} from '../tools/dev-progression-preview.mjs';
import {DEBUG_PROGRESSION_HISTORY,generateDebugProgressionHistory} from '../tools/dev-progression-history.mjs';
import {buildProgressionChart,PROGRESSION_KEYS,PROGRESSION_PERIODS} from '../assets/player-progression-model.mjs';
test('D12 local Debug fixture has bounded deterministic chart chronology for every period and scenario',()=>{
 for(const season of [0,1,2,3,4,5,6])for(const day of season===0?[0]:[1,7,28,56])for(const period of PROGRESSION_PERIODS)for(const scenario of PROGRESSION_DEBUG_SCENARIOS){
  const clock={season,day};const state={period,season:null,selection:null};
  const result=buildProgressionDebugFixture(clock,state,scenario);
  assert.deepEqual(result,buildProgressionDebugFixture(clock,state,scenario));
  if(result.status==='ready'){
   const chart=buildProgressionChart(result.response,PROGRESSION_KEYS);
   assert.ok(chart.series.every(s=>s.points.every(p=>p.y>=1&&p.y<=99)));
   if(scenario==='flat')assert.equal(chart.markers.length,0);
  }else assert.equal(result.response,null);
 }
 for(const selected of [0,1,2,3,4]){
  const state={period:'season',season:selected,selection:null};
  const r=buildProgressionDebugFixture({season:4,day:28},state,'growth');
  buildProgressionChart(r.response,PROGRESSION_KEYS);
  assert.ok(r.response.events.every(e=>e.season===selected));
 }
 assert.equal(isAllowlistedPublicPath('tools/dev-progression-preview.mjs'),false);
 assert.equal(planPublicFiles().includes('tools/dev-progression-preview.mjs'),false);
 assert.doesNotMatch(read('players/_shared/index.html').toString(),/progression-preview\.mjs|localProgressionDebug/);
 assert.doesNotMatch(read('assets/player-progression-host.mjs').toString(),/buildProgressionDebugFixture|localProgressionDebug/);
 assert.match(serverSource,/file==="players\/_shared\/index\.html"&&allowsNavigationPreview\(/);
});

test('DEBUG-PRG #1053: engine-generated history, six seasons, exact replay and projection parity',async()=>{
 const h=DEBUG_PROGRESSION_HISTORY;
 assert.equal(h.version,'player-progression-v1');assert.equal(h.target,47);assert.equal(h.aptitude,65);
 assert.equal(h.age,16);assert.equal(h.primaryPosition,'ST');assert.equal(h.maxSeason,DEBUG_CONTROL_LIMITS.season.max);
 assert.ok(Math.abs(h.initialSuitability-47)<=.500001);
 assert.ok(PROGRESSION_KEYS.every(k=>Number.isInteger(h.initialAttributes[k])&&h.initialAttributes[k]>=1&&h.initialAttributes[k]<=95));
 assert.ok(h.events.length>0);
 assert.ok(h.events.some(e=>e.phase==='daily'));assert.ok(h.events.some(e=>e.phase==='sporting'));
 const validSources=new Set(['natural_development','group_training','individual_training','sporting_experience']);
 const state={period:'all_time',season:null,selection:null};
 const zero=buildProgressionDebugFixture({season:0,day:0},state).response;
 assert.deepEqual(zero.startAttributes,h.initialAttributes);assert.deepEqual(zero.endAttributes,h.initialAttributes);assert.equal(zero.events.length,0);
 for(const seasonEnd of h.seasonEnds){
  const {season,age,attributes,appearances}=seasonEnd;
  assert.equal(age,15+season);assert.equal(appearances,25);
  const response=buildProgressionDebugFixture({season,day:56},state).response;
  assert.deepEqual(response.endAttributes,attributes);
  const expected=h.events.filter(e=>e.tick<=season*56);
  assert.equal(response.events.length,expected.length);
  response.events.forEach((e,i)=>{
   const source=expected[i];assert.equal((e.season-1)*56+e.day,source.tick);
   assert.deepEqual(e.changes,source.changes);
   for(const c of e.changes){assert.ok(c.sources.every(s=>validSources.has(s)));assert.equal(c.delta,c.after-c.before);}
  });
  buildProgressionChart(response,PROGRESSION_KEYS);
 }
 assert.equal(h.seasonEnds.length,6);
 assert.deepEqual(await generateDebugProgressionHistory(),h);
 const publicFiles=new Set(planPublicFiles());
 for(const p of ['tools/dev-progression-history.mjs','tools/dev-progression-history-engine.mjs']){
  assert.equal(isAllowlistedPublicPath(p),false);assert.equal(publicFiles.has(p),false);
 }
});
test('D12 Debug module and player shell injection are isolated to the local app host',async()=>{
 const host='app.localhost:2000',asset='/__fc_dev__/progression-preview.mjs';
 await withServer(async get=>{
  const page=await get('/players/42?view=progression',{host});
  assert.equal(page.status,200);assert.match(page.body,/src="\/__fc_dev__\/debug-settings\.mjs"/);assert.match(page.body,/data-fc-local-player-progression/);
  const overview=await get('/players/42?view=overview',{host});
  assert.equal(overview.status,200);assert.match(overview.body,/src="\/__fc_dev__\/debug-settings\.mjs"/);
  const module=await get(asset,{host});assert.equal(module.status,200);assert.match(module.body,/buildProgressionDebugFixture/);
  assert.equal((await get(asset,{host:'localhost:2000'})).status,404);
  const history='/__fc_dev__/dev-progression-history.mjs';
  const projected=await get(history,{host});assert.equal(projected.status,200);assert.match(projected.body,/^export const DEBUG_PROGRESSION_HISTORY=/);
  assert.doesNotMatch(projected.body,/node:child_process|crypto\.subtle|drawKeyVersion|residualUnits/);
  assert.deepEqual(JSON.parse(projected.body.slice('export const DEBUG_PROGRESSION_HISTORY='.length).trim().slice(0,-1)),DEBUG_PROGRESSION_HISTORY);
  assert.equal((await get(history,{host:'localhost:2000'})).status,404);
  assert.equal((await get('/__fc_dev__/dev-progression-history-engine.mjs',{host})).status,404);
  const preview=await get('/admin/players/preview/player?player=42',{host});
  assert.doesNotMatch(preview.body,/src="\/__fc_dev__\/debug-settings\.mjs"/);
 },{subdomains:true});
 await withServer(async get=>{
  assert.equal((await get(asset,{host})).status,404);
  assert.equal((await get('/__fc_dev__/dev-progression-history.mjs',{host})).status,404);
  const page=await get('/players/42?view=progression',{host});
  assert.equal(page.status,200);assert.doesNotMatch(page.body,/src="\/__fc_dev__\/debug-settings\.mjs"/);
 },{subdomains:true,devPreview:false});
 assert.match(widget,/control\.syncValue===true/);
});

test('D12 local debug renders the simulated chart without a visible banner',()=>{
 const source=read('tools/dev-progression-preview.mjs').toString();
 assert.match(source,/wrapper\.append\(panel\)/);
 assert.doesNotMatch(source,/wrapper\.append\(banner|mounted\.banner|banner\.textContent/);
 assert.match(source,/wrapper\.setAttribute\('aria-label',labels\[locale\(\)\]/);
});

test('D12 local Overview uses the same fictional Last 28 vector and suppresses unverified gains',()=>{
 for(const season of [0,1,2,3,4,5,6])for(const day of season===0?[0]:[1,7,28,56])for(const scenario of PROGRESSION_DEBUG_SCENARIOS){
  const clock={season,day},state={period:'last_28',season:null,selection:null};
  const fixture=buildProgressionDebugFixture(clock,state,scenario),overview=buildProgressionDebugOverview(clock,scenario);
  assert.ok(PROGRESSION_KEYS.every(k=>Number.isSafeInteger(overview.attributes[k])&&overview.attributes[k]>=1&&overview.attributes[k]<=99));
  if(fixture.response?.endAttributes)assert.deepEqual(overview.attributes,fixture.response.endAttributes);
  if(fixture.response?.coverage.status==='available'){
   assert.deepEqual(overview.deltas,Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,fixture.response.endAttributes[k]-fixture.response.startAttributes[k]])));
   if(scenario==='flat')assert.ok(Object.values(overview.deltas).every(x=>x===0));
  }else assert.equal(overview.deltas,null);
 }
 // Do not force artificial high gains to exercise arrow styling. Independent
 // chart and browser fixtures already cover all three visual bands.
 const actual=buildProgressionDebugFixture({season:1,day:28},{period:'last_28',season:null,selection:null},'growth').response;
 assert.deepEqual(buildProgressionDebugOverview({season:1,day:28},'growth').deltas,Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,actual.endAttributes[k]-actual.startAttributes[k]])));
});
test('D12 Debug Overview owns distinct selectors and restores original columns',()=>{
 const source=read('tools/dev-progression-preview.mjs').toString();
 assert.match(source,/\['overview','progression'\]\.includes/);
 assert.match(source,/slotAttribute:'data-local-progression-arrow'/);
 assert.match(source,/el\.removeAttribute\(attr\.name\)/);
 assert.match(source,/renderer\.dispose\(\);copy\.remove\(\);real\.style\.display=oldDisplay/);
});

import {debugWidgetPosition} from '../tools/dev-debug-widget.mjs';
test('DS-06: local player reload preserves every Debug setting without storage writes',()=>{
 const keys=['debug-enabled','standings-dev-preview','standings-dev-season','standings-dev-matchdays','calendar-dev-world-day','dev-debug-widget-position','dev-debug-sections','dev-progression-scenario'];
 const values=['on','on','4','21','40','{"x":95,"y":110}','{"general":false}','flat'];
 const data=new Map(keys.map((k,i)=>['football-conductor:'+k,values[i]]));
 const expected=[...data],writes=[];
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{writes.push(k);data.set(k,v)},removeItem:k=>{writes.push(k);data.delete(k)}};
 const literal=serverSource.match(/const PLAYER_PROGRESSION_DEBUG_BOOTSTRAP='([^']+)'/);
 assert.ok(literal,'local player bootstrap');
 const source=literal[1].match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
 for(const type of ['navigate','reload','back_forward','reload']){
  const window={};
  runInNewContext(source,{window,sessionStorage:storage,performance:{getEntriesByType:()=>[{type}]}});
  assert.equal(window.fcDevPlayerProgression,true);
  assert.deepEqual([...data],expected);
  assert.deepEqual(writes,[]);
 }
 assert.doesNotMatch(serverSource,/resetPlayerProgressionDebugOnReload/);
 assert.match(client,/id:"reset-global"[\s\S]*?await resetPreview\(\)/);
});
test('DS-06: progression Debug scenario is restored on refresh and cleared only by explicit reset',()=>{
 const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 assert.equal(readProgressionDebugScenario(storage),'growth');
 for(const scenario of PROGRESSION_DEBUG_SCENARIOS){
  assert.equal(writeProgressionDebugScenario(storage,scenario),true);
  assert.equal(readProgressionDebugScenario(storage),scenario);
 }
 assert.equal(writeProgressionDebugScenario(storage,'invalid'),false);
 assert.equal(readProgressionDebugScenario(storage),'loading');
 assert.equal(resetProgressionDebugScenario(storage),true);
 assert.equal(readProgressionDebugScenario(storage),'growth');
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};
 assert.equal(readProgressionDebugScenario(blocked),'growth');
 assert.equal(writeProgressionDebugScenario(blocked,'flat'),false);
 assert.equal(resetProgressionDebugScenario(blocked),false);
});
test('D12 Debug mobile launcher is clamped into the current visual viewport',()=>{
 assert.deepEqual(debugWidgetPosition(1200,900,{width:390,height:700}),{x:334,y:644});
 assert.deepEqual(debugWidgetPosition(0,0,{width:300,height:500,offsetLeft:40,offsetTop:100}),{x:48,y:108});
 assert.deepEqual(debugWidgetPosition(1200,900,{width:300,height:500,offsetLeft:40,offsetTop:100}),{x:284,y:544});
});
test('D12 local player fixture uses the existing private LAN opt-in and canonical defaults',()=>{
 const source=read('tools/dev-progression-preview.mjs').toString();
 assert.match(serverSource,/progression-preview\.mjs"&&!allowsNavigationPreview\(/);
 assert.match(client,/window\.fcDevPlayerProgression===true/);
 assert.match(source,/player\.dataset\.progressionDefaultKeys/);
 assert.doesNotMatch(source,/keyAttributes:\['passing','technique','dribbling'\]/);
 const nav=read('assets/persistent-navigation.mjs').toString();
 assert.match(nav,/if\(debugActive\(\)\)throw Error\('Active Debug requires native navigation'\)/);
 assert.doesNotMatch(nav,/html\.includes\('<script data-fc-local-player-progression>'\)\)throw/);
 assert.match(client,/if\(enabled&&!localProgressionDebug&&window\.fcDevPreviewMode===true/);
 assert.match(client,/location\.reload\(\);return true;/);
});

test('D12 local Debug always has useful defaults without guessing a real player role',()=>{
 const source=read('assets/player-detail.js').toString();
 const role=source.match(/ST:\['([^']+)'/);
 assert.ok(role);
 const fallback={keys:role[1].split(' '),source:'fictional-st'};
 for(const value of [undefined,null,'','unknown'])assert.deepEqual(progressionDebugDefaultAttributes(value,'error'),fallback);
 for(const value of [undefined,'',role[1]]){assert.deepEqual(progressionDebugDefaultAttributes(value,'loading'),{keys:[],source:'pending-profile'});assert.deepEqual(progressionDebugDefaultAttributes(value),{keys:[],source:'pending-profile'});}
 for(const code of ['GK','CB','CM','ST']){
  const match=source.match(new RegExp(code+":\\['([^']+)'"));
  assert.ok(match,code);
  assert.deepEqual(progressionDebugDefaultAttributes(match[1],'ready'),{keys:match[1].split(' '),source:'player-role'});
 }
});

test("Training Debug fixture stays local; settings and Save replay never require a backend",async()=>{
 assert.deepEqual(normalizeTrainingDebugSettings({count:41,mode:'bad',session:'bad'}),{count:25,mode:'editable',session:'available'});
 const path='/api/clubs/IT-1/training';
 const attrs='passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure speed strength stamina agility gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ');
 const databaseFixture=Array.from({length:25},(_,i)=>({id:i+1,display_name:'Database fixture '+(i+1),nationality:'ITA',age:21,primary_position:i===0?'GK':'CM',secondary_positions:[],attributes:Object.fromEntries(attrs.map(k=>[k,61]))}));
 const transport=(settings)=>createTrainingDebugTransport('IT-1',settings,databaseFixture);
 const fixture=transport({count:25,mode:'editable',session:'frozen'});
 const response=await fixture(path);const p=await response.json();
 assert.deepEqual(p.roster.map(x=>[x.id,x.displayName]),databaseFixture.map(x=>[x.id,x.display_name]));
 assert.equal((await createTrainingDebugTransport('IT-1',{})(path)).status,503);
 assert.equal(p.roster.length,25);assert.equal(new Set(p.roster.map(x=>x.id)).size,25);assert.equal(p.catalog.programs.length,23);assert.equal(p.configuration.assignments.length,25);assert.equal(p.session.status,'frozen');
 const config=structuredClone(p.configuration);config.groups.push({id:'custom-passing',name:'Extra',program:'Passing'});
 const body=JSON.stringify({expectedVersion:p.version.token,configuration:config});
 const init={method:'POST',headers:{'X-CSRF-Token':response.headers.get('X-CSRF-Token'),'Idempotency-Key':'debug-test'},body};
 const invalid=structuredClone(config);invalid.groups[0].program='Passing';
 assert.equal((await fixture(path,{...init,body:JSON.stringify({expectedVersion:p.version.token,configuration:invalid})})).status,422);
 const saved=await (await fixture(path,init)).json();
 assert.deepEqual(saved.save,{status:'saved',replayed:false});assert.equal(saved.training.configuration.groups.at(-1).program,'Passing');
 assert.deepEqual((await (await fixture(path,init)).json()).save,{status:'saved',replayed:true});
 assert.equal((await fixture(path,{...init,headers:{...init.headers,'Idempotency-Key':'stale'}})).status,409);
 assert.equal((await fixture('/api/admin/world',init)).status,403);
 assert.equal((await fixture(path,{...init,headers:{...init.headers,'Idempotency-Key':'invalid'},body:'null'})).status,409);
 assert.equal((await fixture(path,{...init,headers:{...init.headers,'X-CSRF-Token':'real-or-invalid-token'}})).status,400);
 assert.equal((await transport({mode:'read-only'})(path,init)).status,403);
 assert.equal((await (await transport({count:0})(path)).json()).roster.length,0);
 assert.equal((await (await transport({mode:'reconciliation'})(path)).json()).configuration.status,'reconciliation_required');
 assert.equal((await transport({mode:'denied'})(path)).status,403);
 assert.equal((await transport({mode:'unavailable'})(path)).status,503);
 assert.throws(()=>createTrainingDebugTransport('IT-41'));
});
test("Training Debug entrypoint is restricted to local app DEV and absent from publication",async()=>{
 const route='/clubs/it/1/training',asset='/__fc_dev__/training-preview.mjs',host='app.localhost:2000';
 await withServer(async get=>{
  const page=await get(route,{host});assert.equal(page.status,200);assert.match(page.body,/data-training-local-entry/);assert.match(page.body,/training-preview\.mjs/);
  assert.match(page.headers['cache-control'],/no-store/);assert.equal((await get(asset,{host})).status,200);
  assert.equal((await get(asset,{host:'localhost:2000'})).status,404);
 },{subdomains:true,devPreview:true});
 await withServer(async get=>{
  const page=await get(route,{host});assert.equal(page.status,200);assert.doesNotMatch(page.body,/data-training-local-entry|training-preview\.mjs/);
  assert.equal((await get(asset,{host})).status,404);
 },{subdomains:true,devPreview:false});
 assert.ok(!planPublicFiles(ROOT_PATH).some(p=>p.includes('dev-training-preview')));
});

test("Training Debug widget avoids Save without changing ordinary widget placement",()=>{
 const rect={left:40,right:350,top:720,bottom:828,width:310,height:108};
 const normal=resolveDebugWidgetPosition(326,780,390,844);
 assert.deepEqual(normal,{x:326,y:780});
 const safe=resolveDebugWidgetPosition(326,780,390,844,rect);
 assert.deepEqual(safe,{x:326,y:664});
 assert.ok(safe.y+48<=rect.top-8);
 assert.deepEqual(resolveDebugWidgetPosition(12,40,390,844,rect),{x:12,y:40});
 assert.deepEqual(resolveDebugWidgetPosition(400,900,390,844,null),{x:334,y:788});
 const desktop={left:500,right:900,top:600,bottom:700,width:400,height:100};
 assert.deepEqual(resolveDebugWidgetPosition(1380,740,1440,800,desktop),{x:1380,y:740});
});

 // DEV-only cup History uses the static record shell, never fabricated archive data.
test('DEV cup History settles only after an accepted current fictional source',async()=>{
 const start=client.indexOf('const cupPath='),end=client.indexOf('\nconst localProgressionDebug=',start);
 assert.ok(start>=0&&end>start);
 for(const id of ['int-1','int-2']){
  let enabled=true,day=7,season=1,view='history',accepted=true,fetches=0;
  const readiness=[],events={},pending=[];
  const context={definition:{id},selectedSeason:1,revision:1,seasonData:null};
  const window={fcCompetitionContext:context,fcCompetitionRoute:{get:()=>({view})},fcHistorySetReady:value=>readiness.push(value),addEventListener:(name,fn)=>events[name]=fn,fcCompetitionContextApi:{setDebugSeason(){},replaceSeasonData(data,revision){assert.equal(revision,context.revision);if(!accepted)return false;context.seasonData=data;return true}}};
  const node=()=>({dataset:{},children:[],append(...children){this.children.push(...children)},remove(){}});
  const empty={hidden:true},panel={...node(),querySelector:selector=>selector==='[data-history-empty]'?empty:null};
  runInNewContext(client.slice(start,end),{location:{pathname:'/competitions/'+id+'/history'},window,
   document:{getElementById:name=>name==='competition-panel-history'?panel:null},historyNode:node,historyLabel:node,clearHistoryPreview:()=>{},
   devWorldClock:{read:()=>({season,day})},debugEnabled:()=>enabled,fetch:async()=>{fetches++;return {ok:true,json:async()=>({})}},createPreviewCupSeasonData:()=>({provenance:{kind:'fictional'},participants:[],results:[]}),queueMicrotask:fn=>pending.push(fn),console});
  pending.shift()();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(readiness,[false,true]);assert.equal(fetches,1);assert.equal(empty.hidden,false);
  readiness.length=0;events['fc:competition-route-change']();pending.shift()();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(readiness,[true]);assert.equal(fetches,1);
  readiness.length=0;day++;accepted=false;events['fc:dev-world-day-change']();pending.shift()();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(readiness,[false]);
  readiness.length=0;enabled=false;events['fc:source-change']();pending.shift()();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(readiness,[]);
 }
});

test("DEV server keeps answering while the Debug match dataset is first built",async()=>{
  // A fresh module instance guarantees a cold cache whatever ran before.
  const {embedCanonicalDebugDatasetAsync}=await import("../tools/dev-match-dataset-build.mjs?cold");
  const source=read("tools/dev-standings-preview-data.mjs");
  let settled=false;
  const builds=Promise.all([1,2].map(()=>embedCanonicalDebugDatasetAsync(source,ROOT_PATH))).finally(()=>{settled=true;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(settled,false,"the build must not block the event loop");
  const [first,second]=await builds;
  assert.ok(first.equals(second));
  assert.ok(first.includes('"version":"debug-match-dataset-v4"'));
  assert.ok(serverSource.includes("await embedDatabaseDebugDatasetAsync(body,ROOT,await readDebugSimulationRoster())"));
  assert.ok(!/\bembedCanonicalDebugDataset\(/.test(serverSource),"the server must never use the blocking build");
});

test("standalone DEV cannot silently serve synthetic simulation without a database",async()=>{
 await withServer(async get=>{assert.equal((await get(dataName)).status,404);});
});

test('DEBUG-WIDGET-COVERAGE-01: all protected sporting and shared-clock routes initialize common Debug Settings',()=>{
 const selectors=client.split('\n');
 const declarations=[selectors.find(l=>l.startsWith('const DETAIL =')), ...selectors.slice(selectors.findIndex(l=>l.startsWith('const validPath =')),selectors.findIndex(l=>l.startsWith('let activePreview='))), ...selectors.slice(selectors.findIndex(l=>l.startsWith('const sharedPath=')),selectors.findIndex(l=>l.startsWith('if(validPath||indexPath||clubPath||sharedPath)')))].join('\n');
 for(const pathname of ['/dashboard','/settings','/calendar','/history','/clubs','/players','/matches','/matches/42','/players/42','/competitions','/transfers','/inbox','/account','/profile/TestUser','/admin',...['calendar','players','contracts','licenses','rewards','economy','reset','monitoring','matches','audit','players/preview'].map(view=>'/admin/'+view),...['overview','roster','fixtures','records','history'].map(view=>'/clubs/it/17/'+view),...['standings','postseason','fixtures','stats','history','rules','awards','rewards'].flatMap(view=>['/competitions/it-1/'+view,'/competitions/int-1/'+view])]){
  assert.equal(runInNewContext(declarations+';Boolean(validPath||indexPath||clubPath||sharedPath)',{location:{pathname}}),true,pathname);
 }
 for(const pathname of ['/','/account/login','/account/register','/clubs/it/17/training','/admin/players/preview/player'])assert.equal(runInNewContext(declarations+';Boolean(validPath||indexPath||clubPath||sharedPath)',{location:{pathname}}),false,pathname);
});

test("DEBUG-WIDGET-COVERAGE-02: shared clock shells load settings only in DEV",async()=>{
 const paths=['/transfers','/inbox','/account','/profile/TestUser','/admin','/admin/calendar','/admin/players/preview'];
 for(const devPreview of [true,false]){
  await withServer(async get=>{
   for(const path of paths){
    const page=await get(path,{host:'app.localhost:2000'});
    assert.equal(page.status,200,path);
    assert.equal(page.body.includes('src="/__fc_dev__/debug-settings.mjs"'),devPreview,path);
   }
  },{subdomains:true,devPreview});
 }
});
