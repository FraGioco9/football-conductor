import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const read = p => readFileSync(new URL("../"+p, import.meta.url), "utf8");
const index = read("index.html");
const guide = read("guide/index.html");
const css = read("assets/landing.css");

test("shared branding is linked from Landing and Guide", () => {
  assert.match(index, /href="\/" aria-label="Football Conductor home"/);
  assert.match(guide, /href="\/" aria-label="Football Conductor home"/);
  for (const [page, prefix] of [[index,"./"],[guide,"../"]]) {
    assert.ok(page.includes(prefix+"assets/brand/horizontal-dark.svg"));
    assert.ok(page.includes(prefix+"assets/brand/symbol-dark.svg"));
    assert.match(page, /class="brand-image brand-image-wide"/);
    assert.match(page, /class="brand-image brand-image-symbol"/);
  }
});
test("logo variants are self-contained path-only SVG and use approved name", () => {
  for (const form of ["horizontal","vertical","symbol"]) {
    for (const variant of ["light","dark","mono-graphite","mono-white"]) {
      const path = "assets/brand/"+form+"-"+variant+".svg";
      const svg = read(path);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.match(svg, /<path/);
      assert.match(svg, /aria-label="Football Conductor /);
      for (const id of ["fc-sweeps","fc-baton","fc-pitch","fc-field-markings"]) assert.ok(svg.includes('id="'+id+'"'), path+" contains "+id);
      assert.doesNotMatch(svg, /Football Architect|M177 135A180|(?:id="|href="#)fa-[br]-[A-Z]/);
      const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
      assert.equal(new Set(ids).size, ids.length, path+" unique IDs");
      for (const ref of svg.matchAll(/(?:\bhref="#|url\(#)([^")]+)[")]/g)) assert.ok(ids.includes(ref[1]), path+" resolved "+ref[1]);
      if (form !== "symbol") assert.equal([...svg.matchAll(/<use href="#fc-r-([A-Z])"/g)].map(m=>m[1]).join(""),"CONDUCTOR",path+" second-line lettering");
      assert.doesNotMatch(svg, /<image\b|<text\b|<script\b|data:image\/|<foreignObject/i);
    }
  }
});
test("favicon and PNG icon are present; all five languages remain selectable", () => {
  assert.match(read("favicon.svg"), /viewBox="0 0 64 64"/);
  const ico = readFileSync(new URL("../favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(index.includes('href="./assets/brand/favicon-32.png"'));
  assert.ok(guide.includes('href="../assets/brand/favicon-32.png"'));
  const png = readFileSync(new URL("../assets/brand/favicon-32.png", import.meta.url));
  assert.equal(png.subarray(0,8).toString("hex"), "89504e470d0a1a0a");
  for (const lang of ["en","de","es","fr","it"]) {
    assert.ok(index.includes('data-language="'+lang+'"'));
    assert.ok(guide.includes('data-language="'+lang+'"'));
  }
});
test("compact navbar preserves keyboard focus and mobile layout", () => {
  assert.match(css, /\.brand-mark:focus-visible/);
  assert.match(css, /\.brand-image-wide\{display:none\}/);
  assert.match(css, /\.brand-image-symbol\{display:block;width:44px;height:44px\}/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(index, /<h1 id="page-title">Football Conductor<\/h1>/);
});

test("desktop horizontal logo fits its SVG viewBox without clipping", () => {
  for (const variant of ["light","dark","mono-graphite","mono-white"]) {
    const svg = read("assets/brand/horizontal-"+variant+".svg");
    const match = svg.match(/<svg[^>]*width="(\d+)" height="(\d+)" viewBox="([^"]+)"/);
    assert.ok(match, variant+" has SVG intrinsic dimensions");
    const [x,y,w,h] = match[3].split(" ").map(Number);
    assert.deepEqual([Number(match[1]),Number(match[2])],[w,h]);
    // Includes the conductor emblem and full wordmark (x<=1325,y<=382),
    // and deliberate margins so Chrome cannot clip artwork at the viewBox boundary.
    assert.ok(x<=90 && x+w>=1360,variant+" horizontal margins");
    assert.ok(y<=40 && y+h>=400,variant+" vertical margins");
    assert.match(svg, /<use href="#fc-b-L"/);
    assert.match(svg, /<use href="#fc-r-T"/);
  }
  assert.match(css,/\.brand-mark\{[^}]*width:260px;max-width:calc\(100vw - 222px\);height:79px/);
  assert.match(css,/\.brand-image\{[^}]*object-fit:contain/);
  assert.ok(260+164+20+2*22<=601, "desktop header still fits at 601px breakpoint");
});

// Report the complete read-only tracked-path inventory on the existing native CI lane.
// This diagnostic neither rewrites source nor treats retained legacy evidence as an error.
if(process.env.GITHUB_ACTIONS==='true')test('BRAND-CLEANUP-01 exact checkout namespace inventory',async()=>{
 const {inventory,identifierInventory,nonCodeIdentifierInventory,auditRecordChunks,verifyAuditLog}=await import('../tools/brand-namespace-audit.mjs');
 const result=inventory(process.cwd(),'HEAD');
 const symbols=identifierInventory(process.cwd(),result.head);
 const nonCode=nonCodeIdentifierInventory(process.cwd(),result.head);
 assert.ok(/^[a-f0-9]{40}$/.test(result.head)&&result.trackedPaths>0);
 assert.equal(symbols.head,result.head);
 assert.equal(symbols.trackedPaths,result.trackedPaths);
 assert.equal(nonCode.head,result.head);
 assert.equal(nonCode.trackedPaths,result.trackedPaths);
 const groups=result.groups.map(group=>({name:'rule:'+group.rule,records:group.matches.map(item=>item.path).sort()}));
 groups.push({name:'filenames',records:[...result.filenames].sort()});
 for(const item of symbols.identifiers)groups.push({name:'symbol:'+item.identifier,records:item.matches.map(match=>[match.path,match.occurrences])});
 for(const item of nonCode.identifiers)groups.push({name:'noncode-symbol:'+item.identifier,records:item.matches.map(match=>[match.path,match.occurrences])});
 let chunks=0;
 const frames=['BRAND_AUDIT_V2_BEGIN '+JSON.stringify({head:result.head,trackedPaths:result.trackedPaths,rules:result.groups.length,identifiers:symbols.identifiers.length,nonCodeIdentifiers:nonCode.identifiers.length,groups:groups.length})];
 for(const group of groups){
  for(const chunk of auditRecordChunks(group.name,group.records)){
   frames.push('BRAND_AUDIT_V2_ITEM '+JSON.stringify(chunk));
   chunks++;
  }
 }
 const records=groups.reduce((sum,group)=>sum+group.records.length,0);
 frames.push('BRAND_AUDIT_V2_END '+JSON.stringify({head:result.head,groups:groups.length,chunks,records}));
 assert.deepEqual(verifyAuditLog(frames.join('\n'),result.head),{head:result.head,trackedPaths:result.trackedPaths,groups:groups.length,chunks,records});
 for(const frame of frames)console.log(frame);

 // Numeric 404 private DOM names are retired across the exact tracked checkout.
 assert.deepEqual(result.groups.find(group=>group.rule==='legacy-404-namespace-review').matches,[]);

 // These four coordinated runtime contracts are migrated as a unit.
 // The only retained lexical matches are explicit negative browser assertions.
 const retiredCompetitionGlobals={
  Rules:'tests/competition-rules-model.test.mjs',
  Model:'tests/competition-model.test.mjs',
  Context:'tests/world-competition-runtime.test.mjs',
  ContextApi:'tests/world-competition-runtime.test.mjs'
 };
 for(const [suffix,path] of Object.entries(retiredCompetitionGlobals)){
  const identifier='fa'+'Competition'+suffix;
  const item=symbols.identifiers.find(value=>value.identifier===identifier);
  assert.deepEqual(item?.matches??[],[{path,area:'test-review',occurrences:1}],identifier+' must only occur in its retired-global negative assertion');
 }

 // The fictional standings event is an internal frontend contract, not persisted state.
 const retiredStandingsEvent='fa'+':fictional-standings-change';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredStandingsEvent),false,retiredStandingsEvent+' must not remain in tracked sources');

 // Stats/Awards loading markers are transient DOM contracts, not persisted state.
 for(const suffix of ['StatsLoading','AwardsLoading']){
  const identifier='fa'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===identifier),false,identifier+' must not remain in tracked sources');
 }
 for(const suffix of ['stats-loading','awards-loading']){
  const identifier='data-'+'fa-'+suffix;
  const item=symbols.identifiers.find(value=>value.identifier===identifier);
  assert.deepEqual(item?.matches??[],[{path:'tests/fe-01-visual-parity.mjs',area:'test-review',occurrences:1}],identifier+' must only occur in the historical CSS parity allowlist');
 }

 // Routing and competition first-paint contracts are transient private frontend names.
 for(const suffix of ['AppHref','CompetitionRoute','CompetitionPrebootTabs','FixturesInitialChoice','FixturesInitialProgress','FixturesShell','StandingsKnownIdentity','StandingsLoading',':club-route-change','-competition','-division']){
  const identifier='fa'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===identifier),false,identifier+' must not remain in tracked sources');
 }
 const retiredIdentity='data-'+'fa-'+'standings-identity-first-paint';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredIdentity),false);
 const retiredLoading='data-'+'fa-'+'standings-loading';
 assert.deepEqual(symbols.identifiers.find(value=>value.identifier===retiredLoading)?.matches??[],[
  {path:'tests/clean-ui-03-css-parity.mjs',area:'test-review',occurrences:1},
  {path:'tests/fe-01-visual-parity.mjs',area:'test-review',occurrences:1}
 ]);

 // Player-name spans are transient DOM classes shared by mobile table renderers.
 for(const suffix of ['player-full-name','player-short-name']){
  const identifier='fa-'+suffix;
  const item=symbols.identifiers.find(value=>value.identifier===identifier);
  assert.deepEqual(item?.matches??[],[
   {path:'tests/clean-ui-03-css-parity.mjs',area:'test-review',occurrences:1},
   {path:'tests/fe-01-visual-parity.mjs',area:'test-review',occurrences:1}
  ],identifier+' must only occur in historical CSS parity allowlists');
 }



 // DEV-only season parser hint is transient; no persisted state is renamed.
 const retiredSeasonHint='data-'+'fa-'+'competition-season-first-paint';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredSeasonHint),false,retiredSeasonHint+' must not remain in tracked sources');
 for(const path of ['assets/persistent-navigation.mjs','tools/dev-standings-preview.mjs']){
  assert.equal(read(path).split('data-fc-competition-season-first-paint').length-1,1,path+' canonical DEV season hint');
 }

 // Dashboard runtime-only labels; generated skeleton contracts are separate.
 for(const suffix of ['dash-match-competition','dashboard-names']){
  const retired='fa'+'-'+suffix,canonical='fc-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===retired),false,retired+' must not remain in tracked sources');
  assert.ok(read('assets/dashboard-overview.css').includes('.'+canonical),canonical+' CSS');
  assert.ok(read('assets/dashboard-overview.mjs').includes("className='"+canonical+"'"),canonical+' renderer');
 }

 // Postseason runtime-only match links; the generated bracket shell stays separate.
 const retiredBracketLink='fa'+'-bracket-match-link',canonicalBracketLink='fc-bracket-match-link';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredBracketLink||value.identifier.startsWith(retiredBracketLink+':')),false,retiredBracketLink+' must not remain in tracked sources');
 assert.ok(read('assets/app.css').includes('.'+canonicalBracketLink+'{'),canonicalBracketLink+' CSS');
 assert.ok(read('assets/competition-fixtures.js').includes("anchor.className='"+canonicalBracketLink+"'"),canonicalBracketLink+' renderer');
 assert.ok(read('assets/competition-fixtures.js').includes("querySelectorAll('."+canonicalBracketLink+"')"),canonicalBracketLink+' consumer');

 // Awards runtime pitch and icon presentation; generated card shell is separate.
 for(const suffix of ['pitch','pitch-line','pitch-player','symbol']){
  const retired='fa'+'-awards-'+suffix,canonical='fc-awards-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===retired),false,retired+' must not remain in tracked sources');
  assert.ok(read('assets/competition-awards.css').includes('.'+canonical+'{'),canonical+' CSS');
  assert.ok(read('assets/competition-awards.js').includes('"'+canonical+'"'),canonical+' renderer');
 }

 // World History runtime-only row contents; generated skeleton contracts are separate.
 for(const suffix of ['club','competition','competition-name','crest','list','logo']){
  const retired='fa'+'-world-history-'+suffix,canonical='fc-world-history-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===retired),false,retired+' must not remain in tracked sources');
  assert.ok(read('assets/world-history.css').includes('.'+canonical),canonical+' CSS');
  assert.ok(read('assets/world-history.js').includes(canonical),canonical+' renderer');
 }

 // World History runtime-only season control; shell and skeleton stay separate.
 for(const suffix of ['season-toggle','season-name']){
  const retired='fa'+'-world-history-'+suffix,canonical='fc-world-history-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===retired||value.identifier.startsWith(retired+':')),false,retired+' must not remain in tracked sources');
  assert.ok(read('assets/world-history.js').includes("'"+canonical+"'"),canonical+' renderer');
 }
 const seasonCss=read('assets/world-history.css');
 for(const suffix of ['{',':hover',':focus-visible','[aria-expanded="false"]'])assert.ok(seasonCss.includes('.fc-world-history-season-toggle'+suffix),'season toggle '+suffix);

 // Rewards row helper and its CSS are a separate presentation-only namespace.
 const retiredRewardRow='fa'+'-reward-row',canonicalRewardRow='fc-reward-row';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredRewardRow||value.identifier.startsWith(retiredRewardRow+':')),false,retiredRewardRow+' must not remain in tracked sources');
 assert.ok(read('assets/competition-rewards.css').includes('.'+canonicalRewardRow+'{'),canonicalRewardRow+' CSS');
 assert.ok(read('assets/competition-rewards.css').includes('.'+canonicalRewardRow+':last-child{'),canonicalRewardRow+' last child CSS');
 assert.ok(read('tools/render-competition-rewards.mjs').includes('class="'+canonicalRewardRow+'"'),canonicalRewardRow+' helper');

 // Awards runtime section heading IDs are paired with aria-labelledby.
 const retiredAwardHeading='fa'+'-awards-title-';
 assert.equal(symbols.identifiers.some(value=>value.identifier.startsWith(retiredAwardHeading)),false,retiredAwardHeading+' must not remain in tracked sources');

 // Awards presentation-only CSS selectors have no current generated/runtime producer.
 for(const suffix of ['head','overline','subtitle','status','notice','card-pending']){
  const retired='fa'+'-awards-'+suffix,canonical='fc-awards-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===retired||value.identifier.startsWith(retired+':')),false,retired+' must not remain in tracked sources');
  assert.ok(read('assets/competition-awards.css').includes('.'+canonical),canonical+' CSS selector');
 }

 // The classic route registry is a transient global, not a persisted key.
 const retiredRouteRegistry='fa'+'RoutesRegistry';
 assert.equal(symbols.identifiers.some(value=>value.identifier===retiredRouteRegistry),false,retiredRouteRegistry+' must not remain in tracked sources');

 // Transfers runtime-only presentation markers and animation are not persisted.
 for(const suffix of ['free-agent','free-agent-mark','muted','pulse']){
  const identifier='fa'+'-transfers-'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===identifier),false,identifier+' must not remain in tracked sources');
 }


 // B17: the historical CSS parity inputs are deliberately retained. Every
 // lexical hit in these two files must be a single entry in a reviewed
 // translation list, never an additional live selector or probe.
 const exactTestRecords=path=>symbols.identifiers.flatMap(item=>item.matches.filter(match=>match.path===path).map(match=>[item.identifier,match.occurrences]));
 const sortedRecords=rows=>[...rows].sort(([a],[b])=>a<b?-1:a>b?1:0);
 const parityLists=[
  ['tests/clean-ui-03-css-parity.mjs',[/const renamedCssIdentifiers=new Set\((\[[^\n]+\])\)/,/const renamedDataAttributes=(\[[^\n]+\])/],105],
  ['tests/fe-01-visual-parity.mjs',[/const retiredCssNames=new Set\((\[[\s\S]*?\])\)/],150]
 ];
 for(const [path,patterns,count] of parityLists){
  const source=read(path);
  const names=patterns.flatMap(pattern=>{
   const match=source.match(pattern);
   assert.ok(match,'Missing reviewed historical parity list in '+path);
   return JSON.parse(match[1]);
  }).map(name=>name.replace(/^\./,''));
  assert.equal(names.length,count,'Review changes to the historical parity list in '+path);
  assert.equal(new Set(names).size,names.length,'Duplicate historical parity name in '+path);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(names.map(name=>[name,1])),'Unclassified historical parity identifier in '+path);
 }

 // Reviewed negative assertions and rejected legacy inputs in the competition
 // and crest suites. The VM-only FixtureHooks records are synthetic test
 // injection, not application globals. Tilde denotes the retired prefix so
 // this expected-record manifest does not count itself as a new occurrence.
 const reviewedCompetitionTestRecords=[
  ["tests/competition-stats-view.test.mjs",[["--~-stats-row-height",1],["~-dev-stats-expand-placeholder",1],["~-dev-stats-player-portrait",1],["~CompetitionStats",2],["~StatsSelectedView",2]]],
  ["tests/world-competition-runtime.test.mjs",[["__~FixtureHooks",5],["~:competition-context-change",1],["~CompetitionContext",1],["~CompetitionContextApi",1]]],
  ["tests/competition-navigation.test.mjs",[["data-~-standings-known-identity",1],["~LegendSignature",1],["~TabsRestored",1]]],
  ["tests/competition-fixtures.test.mjs",[["~FixtureHoverSuspended",1],["~Fixtures",1],["~MatchLeg",1],["~MatchLegs",1],["~MatchRow",1]]],
  ["tests/competition-content-state.test.mjs",[["~HistoryContentReady",1],["~HistoryLoading",2]]],
  ["tests/competition-history.test.mjs",[["~HistoryPlayerRecords",1],["~HistoryPlayerUI",1]]],
  ["tests/competition-preboot-tabs.test.mjs",[["~AppRenderLanguage",1],["~AppRenderView",1],["~DisposeCompetitionFirstPaint",1]]],
  ["tests/club-crests.test.mjs",[["~-crest-loading",1],["~-dev-stats-player-portrait",1],["~-flag-rounded-",1],["~ClubCrests",1]]],
  ["tests/awards-ui-qa.test.mjs",[["~-awards-card:hover",1],["~-season-reward-table",1]]],
  ["tests/page-load-03c-first-paint.test.mjs",[["data-~-competition-",1],["data-~-history-early-handoff",1],["data-~-history-early-ready",1],["data-~-history-first-paint-ready",1],["~StatsSelectedView",1]]]
 ];
 for(const [path,records] of reviewedCompetitionTestRecords){
  const expected=records.map(([name,count])=>[name.replace('~','f'+'a'),count]);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(expected),'Unclassified competition/crest test identifier in '+path);
 }

 // B17: CI harness-only environment variables and temporary directory names
 // have been retired. Keep actual compatibility/security contracts visible.
 // Uppercase tilde tokens denote the historical uppercase namespace.
 const reviewedCiTestRecords=[
  ["tests/ci-opt-01-node-runner.test.mjs","rejected legacy scheduler overrides",[["~U_ADMIN_API_TARGET",1],["~U_CI_SERIAL_CHROME",1],["~U_CLUB_QA_DIR",1]]],
  ["tests/ci-opt-02-workflow-contract.test.mjs","Phase 3 workflow contracts",[]],
  ["tests/publication-gate.test.mjs","negative publication assertions",[["__~FixtureHooks",1],["__~_dev__",3]]],
  ["tests/ci-opt-04-05.test.mjs","legacy route transition and trusted checkout negative assertion",[["__~_match_engine__",2],["~-candidate",1]]],
  ["tests/ci-opt-01-workflow-events.test.mjs","synthetic workflow harness",[]],
  ["tests/backend-test-discovery.test.mjs","synthetic temporary directories",[]],
  ["tests/ci-diagnostics.test.mjs","synthetic temporary directories",[]],
  ["tests/ci-impact-planner.test.mjs","synthetic temporary directories",[]],
  ["tests/ci-active-plan.test.mjs","synthetic temporary directories",[]]
 ];
 for(const [path,reason,records] of reviewedCiTestRecords){
  const expected=records.map(([name,count])=>[name.replace('~U','F'+'A').replace('~','f'+'a'),count]);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(expected),'Unclassified CI test identifier in '+path+' ('+reason+')');
 }

 // B17: ephemeral fixture directories have no public or operator identity.
 // Retain negative assertions and real Phase 3 protocols verbatim.
 const reviewedFixtureTestRecords=[
  ["tests/club-pages-browser.test.mjs","negative browser hooks and retired QA directory rejection",[["~U_CLUB_QA_DIR",1],["~-dev-widget",1],["~SidebarAlignFragment",1],["~SidebarPaint",1]]],
  ["tests/admin-world-lifecycle-runner.mts","retired operator opt-in rejection and artifact directory",[["~U_LOCAL_API_AUDIT",1],["~-ci-artifacts",1]]],
  ["tests/theme-browser.test.mjs","Phase 3 visual log protocol",[["~U_VISUAL_FRAME",1]]],
  ["tests/a04-provider-baseline-evidence.test.mjs","negative DEV import/request assertions",[["__~_dev__",2]]],
  ["tests/dev-preview-artifact.test.mjs","negative DEV artifact and browser assertions",[["__~_dev__",4],["~DebugFirstPaintRelease",1],["~DevCalendarClockSnapshot",1]]],
  ["tests/world-calendar-history-browser.test.mjs","isolated browser profile",[]],
  ["tests/generator-windows.test.mjs","Phase 3 artifact directory and retired event assertions",[["~-ci-artifacts",1],["~:stats-shell-selection",2]]],
  ["tests/g10-access-03.test.mjs","isolated fixture",[]],
  ["tests/division-assets.test.mjs","isolated fixture",[]],
  ["tests/g10-public-02-browser.test.mjs","isolated browser profile",[]],
  ["tests/g10-public-02-content.test.mjs","isolated fixture",[]],
  ["tests/players-name-pools.test.mjs","isolated fixture",[]],
  ["tests/player-portrait-chat-export.test.mjs","isolated fixture",[]],
 ];
 for(const [path,reason,records] of reviewedFixtureTestRecords){
  const expected=records.map(([name,count])=>[name.replace('~U','F'+'A').replace('~','f'+'a'),count]);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(expected),'Unclassified fixture test identifier in '+path+' ('+reason+')');
 }

 // B17: admin/DEV and transport residuals are reviewed by exact path.
 // Phase 3 seed/storage/operator and Phase 4 security contracts must not
 // be renamed by frontend cleanup. Negative assertions remain intact.
 const reviewedAdminDevTestRecords=[
  ["tests/admin-settings-browser.mjs","synthetic club key and retired session-state cleanup",[["~U-320",1],["~:admin:matches:last-request:v1",2]]],
  ["tests/dev-shared-d1.test.mjs","Phase 4 pool header; rejected legacy Phase 3 environment overrides",[["x-~-expected-pool",1],["~U_ADMIN_API_TARGET",1],["~U_ADMIN_API_POOL",1],["~U_DEV_LAN",1],["~U_DEV_LAN_HOST",1],["~U_DEV_OPERATOR_SOURCE",1]]],
  ["tests/admin-public-preview.test.mjs","negative DEV route exposure",[["__~_dev__",4]]],
  ["tests/admin-world-isolation.test.mjs","negative public artifact allowlist",[["__~_dev__",1]]],
  ["tests/dev-preview-02c-isolation.test.mjs","negative debug artifact exposure",[["__~_dev__",1]]],
  ["tests/dev-preview-02d-security.test.mjs","intentionally rejected legacy DEV artifact fixtures",[["__~_dev__",3]]],
  ["tests/dev-standings-preview.test.mjs","negative retired DEV hooks and artifact exposure",[["~DevCalendarClockSnapshot",1],["__~_dev__",3],["data-~-competition-season-verified",1],["~CompetitionSeasonVerified",1],["~-dev-preview-toolbar",1],["~-dev-preview-label",1],["~-dev-preview-exit",1],["~DevClub",1],["~:club-",1],["~NavigationPreview",1],["~DevNavigationCatalogue",2]]],
  ["tests/admin-players-preview.test.mjs","Phase 3 history/seed compatibility and rejected next seed",[["~AdminGeneratorOptions",3],["~-auto-",2],["~-next-",1]]],
  ["tests/admin-settings.test.mjs","Phase 3 trial seed reproducibility",[["~-official-trial-01",2]]],
  ["tests/admin-page.test.mjs","negative retired admin session and runtime identifiers",[["~:admin:matches:last-request:v1",1],["~Admin",1],["~:admin-access",1]]],
  ["tests/admin-permissions-cache.test.mjs","negative legacy storage and cache globals",[["~:admin:permissions:v1",2],["~AdminPermissionsCache",1]]],
  ["tests/admin-world-lifecycle-browser.mjs","Phase 4 cookie contracts and negative DEV state",[["~_player_local",1],["~_admin",1],["~DevPreviewMode",1],["~DevCurrentSeason",1]]],
  ["tests/dev-admin-api-proxy.test.mjs","Phase 4 protected cookie transport and #1007 denomination compatibility",[["X-~U-CC-Denomination",1],["~_admin_local",3],["~_player_local",17],["x-~-cc-denomination",4]]],
  ["tests/shared-nonproduction-proxy.test.mjs","Phase 4 cookie and pool-header transport, including D13 Training Save", [["X-~U-CC-Denomination",1],["~_player",14],["~_player_local",28],["x-~-cc-denomination",4],["x-~-expected-pool",7]]],
  ["tests/a05-08-dev-world-integration.test.mjs","negative retired world-clock event and global",[["~DevWorldClockSnapshot",1],["~:world-clock-snapshot",1]]],
  ["tests/canonical-world-state.test.mjs","negative retired source and invalidation events",[["~:source-change",1],["~:world-invalidated",1]]],
  ["tests/a05-10-final-consumer-evidence.test.mjs","negative retired clock dependency",[["~WorldClockSnapshot",2]]]
 ];
 for(const [path,reason,records] of reviewedAdminDevTestRecords){
  const expected=records.map(([name,count])=>[name.replace('~U','F'+'A').replace('~','f'+'a'),count]);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(expected),'Unclassified admin/DEV test identifier in '+path+' ('+reason+')');
 }

 // B17: the remaining application test consumers are explicitly classified.
 // A mixed-case tilde distinguishes the hexadecimal regex false positive.
 const reviewedAppTestRecords=[
  ["tests/account-ui.test.mjs","negative account global",[["~AccountUI",1]]],
  ["tests/app-home.test.mjs","Phase 3 clock handoff compatibility and negative global",[["~:shell-clock-handoff:v1",1],["~ShellClockHint",1]]],
  ["tests/app-subdomain-preview.test.mjs","legacy shell rejection fixture",[["~-shell-nav",1]]],
  ["tests/club-pages.test.mjs","negative first-paint marker",[["~-club-first-paint",1]]],
  ["tests/club-roster.test.mjs","Phase 3 roster nonce/event compatibility",[["~:roster-contracts-changed",2],["~:roster-contracts:v1",1]]],
  ["tests/competition-model.test.mjs","negative global",[["~CompetitionModel",1]]],
  ["tests/competition-rewards.test.mjs","negative CSS marker",[["~-reward-",1]]],
  ["tests/competition-rules-model.test.mjs","negative global",[["~CompetitionRules",1]]],
  ["tests/competition-stats-provider.test.mjs","negative DEV global",[["~DevStatsProvider",1]]],
  ["tests/division-allocations.test.mjs","hexadecimal regex range, not a namespace",[["~M-f",3]]],
  ["tests/inbox-page.test.mjs","Phase 3 storage compatibility and negative event/global",[["~:inbox-",1],["~:inbox:hint:v1",2],["~:inbox:session-epoch:v1",2],["~InboxNavigation",2]]],
  ["tests/international-cups-ui.test.mjs","negative score marker",[["data-~-score",1]]],
  ["tests/match-detail.test.mjs","negative logo filter identifiers",[["~-match-logo-ivory-outline",1],["~-match-logo-union-outline",1]]],
  ["tests/player-detail.test.mjs","negative view disposal hook and #1007 denomination compatibility",[["~DisposePlayerViewTabs",1],["x-~-cc-denomination",4]]],
  ["tests/player-history-view.test.mjs","negative scroll disposal hook",[["~DisposePlayerHistoryScroll",1]]],
  ["tests/player-matches-network-browser.mjs","currency transport fixture #891/#894",[["X-~U-CC-Denomination",2]]],
  ["tests/player-progression-browser.mjs","currency transport fixture #891/#894; synthetic Player response",[["X-~U-CC-Denomination",1]]],
  ["tests/player-transport-734-browser.mjs","currency transport fixture #891/#894",[["X-~U-CC-Denomination",2]]],
  ["tests/players-directory.test.mjs","Phase 3 history.state fallback",[["~PlayersReturn",4]]],
  ["tests/players-mobile-574.test.mjs","negative compact marker",[["~Compact",1]]],
  ["tests/profile-navigation-browser.mjs","Phase 3 session epoch compatibility",[["~:inbox:session-epoch:v1",1]]],
  ["tests/profile-sidebar.test.mjs","negative navigation events",[["~:navigation-change",1],["~:profile-route-change",2]]],
  ["tests/sh-01-sporting-contract.test.mjs","negative browser globals",[["~RulesRegistry",1],["~SportingContract",1]]],
  ["tests/shared-shell-734-browser.mjs","currency transport fixture and negative DEV global",[["X-~U-CC-Denomination",1],["~NavigationPreview",1]]],
  ["tests/world-calendar-browser.test.mjs","negative calendar event capture",[["~:calendar-selection-change",1],["~:calendar-ui-ready",1],["~:public-calendar-change",1]]],
  ["tests/world-calendar-ui.test.mjs","negative calendar event",[["~:calendar-selection-change",1]]],
  ["tests/world-divisions.test.mjs","negative fixture hook exposure",[["__~FixtureHooks",1]]]
 ];
 for(const [path,reason,records] of reviewedAppTestRecords){
  const expected=records.map(([name,count])=>[name.replace('~U','F'+'A').replace('~M','F'+'a').replace('~','f'+'a'),count]);
  assert.deepEqual(sortedRecords(exactTestRecords(path)),sortedRecords(expected),'Unclassified application test identifier in '+path+' ('+reason+')');
 }

 // Phase 2B final lexical retirement guard. Keep only the individually scoped
 // compatibility/currency contracts below; they are owned by later phases.
 // Limits are upper bounds: approved future retirement is always allowed.
 const phase2bAllowed=new Map([
  ["X-FA-CC-Denomination","currency #891/#894",[["assets/player-detail.js",1]]],
  ["fa-auto-","Phase 3 generation seed compatibility",[["assets/admin-players-preview.js",1],["assets/admin-players.js",1]]],
  ["fa-nav01-expanded","Phase 3 browser storage/session compatibility",[["404.html",2],["account/index.html",2],["account/login/index.html",2],["account/recover/index.html",2],["account/register/index.html",2],["account/verify-email/index.html",2],["admin/audit/index.html",2],["admin/calendar/index.html",2],["admin/contracts/index.html",2],["admin/economy/index.html",2],["admin/index.html",2],["admin/licenses/index.html",2],["admin/matches/index.html",2],["admin/monitoring/index.html",2],["admin/players/index.html",2],["admin/players/preview/index.html",2],["admin/players/preview/player/index.html",2],["admin/reset/index.html",2],["admin/rewards/index.html",2],["assets/sidebar-evolution.js",3],["assets/sidebar-first-paint.js",2],["calendar/index.html",2],["clubs/_shared/index.html",2],["clubs/_training/index.html",2],["clubs/index.html",2],["competitions/_shared/index.html",2],["competitions/br-1/index.html",2],["competitions/br-2/index.html",2],["competitions/de-1/index.html",2],["competitions/de-2/index.html",2],["competitions/eng-1/index.html",2],["competitions/eng-2/index.html",2],["competitions/es-1/index.html",2],["competitions/es-2/index.html",2],["competitions/fr-1/index.html",2],["competitions/fr-2/index.html",2],["competitions/index.html",2],["competitions/int-1/index.html",2],["competitions/int-2/index.html",2],["competitions/it-1/index.html",2],["competitions/it-2/index.html",2],["competitions/nl-1/index.html",2],["competitions/nl-2/index.html",2],["competitions/pt-1/index.html",2],["competitions/pt-2/index.html",2],["dashboard/index.html",2],["history/index.html",2],["inbox/index.html",2],["matches/_shared/index.html",2],["matches/index.html",2],["players/_shared/index.html",2],["players/index.html",2],["profile/_shared/index.html",2],["settings/index.html",2],["transfers/index.html",2]]],
  ["fa-next-","Phase 3 generation seed compatibility",[["assets/admin-players.js",1]]],
  ["fa:admin:matches:last-request:v1","Phase 3 browser storage/session compatibility",[["assets/admin-matches.mjs",1]]],
  ["fa:admin:nav-visible:v1","Phase 3 browser storage/session compatibility",[["404.html",1],["account/index.html",1],["account/login/index.html",1],["account/recover/index.html",1],["account/register/index.html",1],["account/verify-email/index.html",1],["admin/audit/index.html",1],["admin/calendar/index.html",1],["admin/contracts/index.html",1],["admin/economy/index.html",1],["admin/index.html",1],["admin/licenses/index.html",1],["admin/matches/index.html",1],["admin/monitoring/index.html",1],["admin/players/index.html",1],["admin/players/preview/index.html",1],["admin/players/preview/player/index.html",1],["admin/reset/index.html",1],["admin/rewards/index.html",1],["assets/account-login.js",1],["assets/account-settings.js",1],["assets/profile-navigation.js",1],["assets/sidebar-first-paint.js",1],["calendar/index.html",1],["clubs/_shared/index.html",1],["clubs/_training/index.html",1],["clubs/index.html",1],["competitions/_shared/index.html",1],["competitions/br-1/index.html",1],["competitions/br-2/index.html",1],["competitions/de-1/index.html",1],["competitions/de-2/index.html",1],["competitions/eng-1/index.html",1],["competitions/eng-2/index.html",1],["competitions/es-1/index.html",1],["competitions/es-2/index.html",1],["competitions/fr-1/index.html",1],["competitions/fr-2/index.html",1],["competitions/index.html",1],["competitions/int-1/index.html",1],["competitions/int-2/index.html",1],["competitions/it-1/index.html",1],["competitions/it-2/index.html",1],["competitions/nl-1/index.html",1],["competitions/nl-2/index.html",1],["competitions/pt-1/index.html",1],["competitions/pt-2/index.html",1],["dashboard/index.html",1],["history/index.html",1],["inbox/index.html",1],["matches/_shared/index.html",1],["matches/index.html",1],["players/_shared/index.html",1],["players/index.html",1],["profile/_shared/index.html",1],["settings/index.html",1],["transfers/index.html",1]]],
  ["fa:admin:permissions:v1","Phase 3 browser storage/session compatibility",[["404.html",1],["account/index.html",1],["account/login/index.html",1],["account/recover/index.html",1],["account/register/index.html",1],["account/verify-email/index.html",1],["admin/audit/index.html",1],["admin/calendar/index.html",1],["admin/contracts/index.html",1],["admin/economy/index.html",1],["admin/index.html",1],["admin/licenses/index.html",1],["admin/matches/index.html",1],["admin/monitoring/index.html",1],["admin/players/index.html",1],["admin/players/preview/index.html",1],["admin/players/preview/player/index.html",1],["admin/reset/index.html",1],["admin/rewards/index.html",1],["assets/account-login.js",1],["assets/account-settings.js",1],["assets/admin-permissions-cache.js",1],["assets/profile-navigation.js",1],["assets/sidebar-first-paint.js",1],["calendar/index.html",1],["clubs/_shared/index.html",1],["clubs/_training/index.html",1],["clubs/index.html",1],["competitions/_shared/index.html",1],["competitions/br-1/index.html",1],["competitions/br-2/index.html",1],["competitions/de-1/index.html",1],["competitions/de-2/index.html",1],["competitions/eng-1/index.html",1],["competitions/eng-2/index.html",1],["competitions/es-1/index.html",1],["competitions/es-2/index.html",1],["competitions/fr-1/index.html",1],["competitions/fr-2/index.html",1],["competitions/index.html",1],["competitions/int-1/index.html",1],["competitions/int-2/index.html",1],["competitions/it-1/index.html",1],["competitions/it-2/index.html",1],["competitions/nl-1/index.html",1],["competitions/nl-2/index.html",1],["competitions/pt-1/index.html",1],["competitions/pt-2/index.html",1],["dashboard/index.html",1],["history/index.html",1],["inbox/index.html",1],["matches/_shared/index.html",1],["matches/index.html",1],["players/_shared/index.html",1],["players/index.html",1],["profile/_shared/index.html",1],["settings/index.html",1],["transfers/index.html",1]]],
  ["fa:inbox:hint:v1","Phase 3 browser storage/session compatibility",[["assets/profile-navigation.js",1]]],
  ["fa:inbox:session-epoch:v1","Phase 3 browser storage/session compatibility",[["assets/profile-navigation.js",1]]],
  ["fa:player:account-entry:v1","Phase 3 browser storage/session compatibility",[["assets/account-login.js",1],["assets/account-settings.js",1],["assets/profile-navigation.js",1]]],
  ["fa:player:anonymous:v1","Phase 3 browser storage/session compatibility",[["assets/account-login.js",1],["assets/account-settings.js",1],["assets/profile-navigation.js",1]]],
  ["fa:player:skip-login-session-probe:v1","Phase 3 browser storage/session compatibility",[["assets/account-login.js",1],["assets/account-settings.js",1],["assets/profile-navigation.js",1]]],
  ["fa:roster-contracts-changed","Phase 3 roster event/nonce compatibility",[["assets/club-page.js",1]]],
  ["fa:roster-contracts:v1","Phase 3 browser storage/session compatibility",[["assets/club-page.js",1]]],
  ["fa:shell-clock-handoff:v1","Phase 3 browser storage/session compatibility",[["404.html",2],["account/index.html",2],["account/login/index.html",2],["account/recover/index.html",2],["account/register/index.html",2],["account/verify-email/index.html",2],["admin/audit/index.html",2],["admin/calendar/index.html",2],["admin/contracts/index.html",2],["admin/economy/index.html",2],["admin/index.html",2],["admin/licenses/index.html",2],["admin/matches/index.html",2],["admin/monitoring/index.html",2],["admin/players/index.html",2],["admin/players/preview/index.html",2],["admin/players/preview/player/index.html",2],["admin/reset/index.html",2],["admin/rewards/index.html",2],["assets/role-navigation.js",2],["calendar/index.html",2],["clubs/_shared/index.html",2],["clubs/_training/index.html",2],["clubs/index.html",2],["competitions/_shared/index.html",2],["competitions/br-1/index.html",2],["competitions/br-2/index.html",2],["competitions/de-1/index.html",2],["competitions/de-2/index.html",2],["competitions/eng-1/index.html",2],["competitions/eng-2/index.html",2],["competitions/es-1/index.html",2],["competitions/es-2/index.html",2],["competitions/fr-1/index.html",2],["competitions/fr-2/index.html",2],["competitions/index.html",2],["competitions/int-1/index.html",2],["competitions/int-2/index.html",2],["competitions/it-1/index.html",2],["competitions/it-2/index.html",2],["competitions/nl-1/index.html",2],["competitions/nl-2/index.html",2],["competitions/pt-1/index.html",2],["competitions/pt-2/index.html",2],["dashboard/index.html",2],["history/index.html",2],["inbox/index.html",2],["matches/_shared/index.html",2],["matches/index.html",2],["players/_shared/index.html",2],["players/index.html",2],["profile/_shared/index.html",2],["settings/index.html",2],["transfers/index.html",2]]],
  ["faAdminGeneratorOptions","Phase 3 history.state compatibility",[["assets/admin-players.js",1]]],
  ["faPlayersReturn","Phase 3 history.state compatibility",[["assets/players-directory.js",2]]]
 ].map(([identifier,owner,records])=>[identifier,{owner,paths:new Map(records)}]));
 // The inventory's own test contains the scoped frontend allowlist and
 // three intentionally synthetic parser tokens. Do not blanket-exempt it.
 const auditSelfPath='tests/branding.test.mjs';
 const auditSelfRecords=[...phase2bAllowed.keys()].map(name=>[name,1]);
 auditSelfRecords.push(['--'+'fa'+'-token',2],['fa'+':legacy-key:v1',2],['fa'+'Sample',5]);
 assert.deepEqual(sortedRecords(exactTestRecords(auditSelfPath)),sortedRecords(auditSelfRecords),'Unclassified inventory self-test identifier');
 const reviewedTestPaths=new Set([auditSelfPath,...[parityLists,reviewedCompetitionTestRecords,reviewedCiTestRecords,reviewedFixtureTestRecords,reviewedAdminDevTestRecords,reviewedAppTestRecords].flatMap(list=>list.map(([path])=>path))]);
 for(const item of symbols.identifiers)for(const match of item.matches){
  if(match.path.startsWith('tests/'))assert.ok(reviewedTestPaths.has(match.path),'Unclassified test path '+match.path+' ('+item.identifier+')');
 }

 // B17: explicitly route remaining tooling and non-code inventory by path.
 // Tooling reasons are source-reviewed; documentation/wordmark ownership is
 // preliminary path-based routing, not authorization to rewrite historical data.
 const reviewedToolRecords=[
  ["tools/benchmark-standings-first-paint.mjs","Phase 3 performance log protocol",[["~U_PERF",1],["~U_PERF_SUMMARY",1]]],
  ["tools/brand-namespace-audit.mjs","audit patterns intentionally match retired contracts",[["~U-MAIN-PROTECTION",1],["X-~U-ARC",1],["__~L_dev__",2],["~L-nav01-expanded",1],["~L-preview-source-",1],["~L:roster-contracts:v",1],["~L_player",1]]],
  ["tools/ci-opt-01-node-runner.mjs","negative CI environment overrides",[["~U_ADMIN_API_POOL",2],["~U_ADMIN_API_TARGET",2],["~U_CI_SERIAL_CHROME",1],["~U_CLUB_QA_DIR",2],["~U_DEV_LAN",2],["~U_DEV_LAN_HOST",2],["~U_DEV_OPERATOR_SOURCE",2]]],
  ["tools/ci-run.mjs","Phase 3 CI artifact path",[["~L-ci-artifacts",1]]],
  ["tools/dev-admin-api-proxy.mjs","currency header transport #891/#894",[["X-~U-CC-Denomination",1],["x-~L-cc-denomination",1]]],
  ["tools/dev-standings-preview-data.mjs","Phase 3 deterministic preview seeds",[["~U-POSTSEASON-DEV-v1:",1],["~U-STANDINGS-DEV-v",1]]],
  ["tools/dev-standings-preview.mjs","negative legacy route rejection",[["__~L_dev__",1],["__~L_match_engine__",1]]],
  ["tools/players-generation-audit.mjs","Phase 3 reproducibility seeds",[["~L-audit-independent-02",1],["~L-audit-independent-03",1],["~L-official-trial-01",3],["~L-role-qa-01",1],["~L-role-qa-02",1]]],
  ["tools/players-generation-phase1-qa.mjs","Phase 3 reproducibility seeds",[["~L-official-trial-01",1],["~L-phase1-independent-02",1],["~L-phase1-independent-03",1]]],
  ["tools/players-generation-trial.mjs","Phase 3 reproducibility seeds",[["~L-official-trial-01",11],["~L-official-trial-02",1],["~L-players-01",1],["~L-trial-01",1]]],
  ["tools/players-secondary-frequency-audit.mjs","Phase 3 reproducibility seeds",[["~L-audit-independent-02",1],["~L-audit-independent-03",1],["~L-official-trial-01",1]]],
  ["tools/players-suitability-extremes-qa.mjs","Phase 3 reproducibility seed assertion",[["~L-official-trial-01",1]]],
  ["tools/publication-guard.mjs","negative fixture exposure guard",[["__~LFixtureHooks",1]]],
  ["tools/render-role-navigation.mjs","historical shell normalization input",[["~L-shell-",1],["~L-shell-content-scroll",1]]],
  ["tools/shared-nonproduction-proxy.mjs","Phase 4 cookie/pool header and currency transport",[["X-~U-CC-Denomination",1],["~L_player",2],["~L_player_local",2],["x-~L-cc-denomination",1],["x-~L-expected-pool",4]]],
  ["tools/validate-division-assets.mjs","hexadecimal regex, not a namespace",[["~N-F",1]]],
  ["tools/validate-provisional-allocations.mjs","hexadecimal regex, not a namespace",[["~M-f",1]]]
 ];
 const reviewedNonCodeRecords=[
  ["docs/ci/legacy-workflow-fixtures/admin-world-checks.yml.txt","Byte-exact retired CI source fixture",[["~L-ci-arti~Lcts",4],["~L-trusted-base",2]]],
  ["docs/ci/legacy-workflow-fixtures/ci-opt-03-full-gate.yml.txt","Byte-exact retired CI source fixture",[["~L-candidate",2],["~L-trusted-base",2]]],
  ["docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt","Byte-exact retired CI source fixture",[["~L-browser-",1],["~L-browser-lane-",1],["~L-ci-arti~Lcts",1],["~L-trusted-public",2]]],
  ["docs/ci/legacy-workflow-fixtures/landing-checks.yml.txt","Byte-exact retired CI source fixture",[["~L-ci-arti~Lcts",8],["~L-site-",2],["~L-trusted-public",2]]],
  ["docs/architecture/api-cleanup-01.md","currency transport #891/#894", [["X-~U-CC-Denomination",1]]],
  ["backend/docs-account-shared-controls-profile.md","Phase 5 historical design or behavioral evidence review",[["~LBindCompetitionMenu",1]]],
  ["backend/docs-auth-security-be-05.md","Phase 3/4 security and operator documentation",[["X-~U-Expected-Pool",1],["~L-admin-csrf-v1",1],["~L-player-csrf-v1",1],["~L_player",1],["~L_player_local",1]]],
  ["backend/docs-hosted-preview.md","#804/Phase 3 historical environment documentation",[["~L-preview-review",1]]],
  ["backend/docs-shared-nonproduction.md","Phase 3/4 security and operator documentation",[["X-~U-Expected-Pool",1],["~L_player",1],["~L_player_local",1]]],
  ["backend/wrangler.shared-dev.toml","#804 Worker/D1 configuration",[["~L-admin-world-shared-d1-local",1]]],
  ["backend/wrangler.toml","#804 Worker/D1 configuration",[["~L-admin-world-local",2]]],
  ["docs/admin-club-licenses.md","#804/Phase 3 historical environment documentation",[["~L-admin-world-local",1]]],
  ["docs/admin-world-01-operations.md","Phase 3/4 security and operator documentation",[["~U_ADMIN_API_TARGET",4],["~L_admin",1],["~L_admin_local",1]]],
  ["docs/admin-world-01-pr1-design.md","Phase 3/4 security and operator documentation",[["~L_admin",1]]],
  ["docs/arc-denomination-830.md","#891/#894 currency contract documentation",[["X-~U-ARC-Denomination",1]]],
  ["docs/architecture/a05-03-world-viewed-contexts.md","Phase 5 historical design or behavioral evidence review",[["~LWorldClockAdapter",1]]],
  ["docs/architecture/a05-04-competition-progress-projections.md","Phase 5 historical design or behavioral evidence review",[["~LWorldCalendarModel",1],["~LWorldClockAdapter",1]]],
  ["docs/architecture/a05-05-event-verification-boundary.md","Phase 5 historical design or behavioral evidence review",[["~LWorldCalendarModel",2],["~LWorldClockAdapter",1]]],
  ["docs/architecture/a06-02-consumer-dependency-map.md","Phase 5 historical design or behavioral evidence review",[["~L:world-clock-snapshot",1],["~LWorldCalendarModel",1],["~LWorldClockAdapter",1]]],
  ["docs/architecture/fe-01-design-system.md","Phase 5 historical design or behavioral evidence review",[["~L-shell-",1]]],
  ["docs/architecture/nav-persist-01.md","Phase 5 historical design or behavioral evidence review",[["~LClubCrests",1]]],
  ["docs/brand-cleanup-895.md","historical audit and future-phase ownership",[["--~L-space-2",1],["__~L_dev__",1],["~L-admin-csrf-v1:",1],["~L-b",1],["~L-player-csrf-v1:",1],["~LDebug",1],["~LDev",1],["~LShell",1],["~L_player",1],["~L_player_local",1]]],
  ["docs/brand/conductor/horizontal-dark.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/horizontal-light.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/horizontal-mono-graphite.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/horizontal-mono-white.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/vertical-dark.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/vertical-light.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/vertical-mono-graphite.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/brand/conductor/vertical-mono-white.svg","Phase 5 wordmark glyph identity review",[["~L-b-A",2],["~L-b-B",2],["~L-b-F",2],["~L-b-L",3],["~L-b-O",3],["~L-b-T",2],["~L-r-C",3],["~L-r-D",2],["~L-r-N",2],["~L-r-O",3],["~L-r-R",2],["~L-r-T",2],["~L-r-U",2]]],
  ["docs/calendar/world-calendar.en.md","Phase 5 historical design or behavioral evidence review",[["~LWorldCalendar",1],["~LWorldCalendarModel",1]]],
  ["docs/ci/README.md","Phase 3 diagnostic documentation and retained report protocols",[["~U_CI_SERIAL_CHROME",1],["~U_PERF",1],["~U_PERF_SUMMARY",1],["~U_VISUAL_FRAME",1],["~L-ci-arti~Lcts",1]]],
  ["docs/ci/ci-opt-04-05.md","Phase 3 CI or diagnostic documentation",[["~U-MAIN-PROTECTION",1]]],
  ["docs/ci/test-suite-508-baseline.md","Phase 3 CI or diagnostic documentation",[["~LCompetitionRoute",1]]],
  ["docs/clubs/club-fixtures-qa.md","Phase 5 historical design or behavioral evidence review",[["data-~L-standings-loading",1]]],
  ["docs/currency-brand-891-cutover.md","#891/#894 currency contract documentation",[["X-~U-CC-Denomination",1]]],
  ["docs/currency-brand-891.md","#891/#894 currency contract documentation",[["X-~U-ARC-Denomination",1],["X-~U-CC-Denomination",1]]],
  ["docs/dashboard-world-overview-575.md","Phase 5 historical design or behavioral evidence review",[["~LWorldState",1]]],
  ["docs/dev-preview-shared-d1.md","#804/Phase 3 historical environment documentation",[["~L-admin-world-local",1],["~L-local-d1-",1],["~L-players-transfer-",1]]],
  ["docs/g10-access-01-collaborator-gate.md","Phase 3 protected route and exposure documentation",[["__~L_dev__",5]]],
  ["docs/g10-access-04-final-review.md","Phase 3 protected route and exposure documentation",[["__~L_dev__",1]]],
  ["docs/g10-access-05-protected-architecture.md","Phase 3 protected route and exposure documentation",[["__~L_dev__",1]]],
  ["docs/g10-access-07-authorization-matrix.md","Phase 3 protected route and exposure documentation",[["__~L_dev__",6]]],
  ["docs/g10-public-02-exposure-audit.md","Phase 3 protected route and exposure documentation",[["__~L_dev__",9]]],
  ["docs/perf-api-01-baseline.md","Phase 5 historical design or behavioral evidence review",[["~L:admin:permissions:v1",1],["~L:roster-affiliations:v1",1],["~L:world-invalidated",1]]],
  ["docs/player-contract-view-822.md","#891/#894 currency contract documentation",[["X-~U-CC-Denomination",1]]],
  ["docs/player-numeric-ids-local-migration.md","#804/Phase 3 historical environment documentation",[["~L-admin-world-local",5],["~L-local-d1-before-player-ids-",1]]],
  ["docs/superpowers/plans/2026-10-19-postseason-debug-results.md","Phase 5 historical design or behavioral evidence review",[["~LPostseason",1]]],
  ["docs/superpowers/plans/2026-10-23-configurable-competition-pages.md","Phase 5 historical design or behavioral evidence review",[["__~L_dev__",1],["~L-competition",1],["~L-division",2],["~L:competition-context-change",1],["~L:competition-route-change",1],["~LCompetitionContext",2],["~LCompetitionDivision",1],["~LCompetitionModel",1],["~LCompetitionRules",1],["~LCompetitionRulesView",1],["~LCompetitionStats",1]]],
  ["docs/superpowers/plans/2026-10-26-a06-12-behavioral-evidence.md","Phase 5 historical design or behavioral evidence review",[["~L:world-clock-snapshot",1]]],
  ["docs/superpowers/plans/2026-10-27-admin-world-foundation.md","Phase 5 historical design or behavioral evidence review",[["~L_admin",1]]],
  ["docs/superpowers/plans/2026-10-30-account-form-usability.md","Phase 5 historical design or behavioral evidence review",[["~LBindCompetitionMenu",1]]],
  ["docs/superpowers/specs/2026-10-23-configurable-competition-pages-design.md","Phase 5 historical design or behavioral evidence review",[["~L-division",1],["~LCompetitionContext",1],["~LCompetitionDivision",1]]],
  ["docs/superpowers/specs/2026-10-31-shared-nonproduction-backend-design.md","Phase 3/4 security and operator documentation",[["~L_player",1],["~L_player_local",1]]],
  ["docs/world-history-581.md","Phase 5 historical design or behavioral evidence review",[["__~L_dev__",1],["~LBindCompetitionMenu",1]]],
  ["match-engine/research/ME-CLEAN-ACTION-LABS-MIGRATION.md","Phase 5 historical design or behavioral evidence review",[["__~L_match_engine__",1]]]
 ];
 const decodeReview=name=>name.replace(/~[LUMN]/g,token=>({'~L':'f'+'a','~U':'F'+'A','~M':'F'+'a','~N':'f'+'A'})[token]);
 const assertReviewedScope=(inventory,reviewed,inScope,label)=>{
  const allowed=new Map(reviewed.map(([path,reason,records])=>[path,{reason,records:new Map(records.map(([name,count])=>[decodeReview(name),count]))}]));
  for(const item of inventory.identifiers)for(const match of item.matches){
   if(!inScope(match.path))continue;
   const entry=allowed.get(match.path);
   assert.ok(entry&&match.occurrences<=(entry.records.get(item.identifier)??0),'Unclassified '+label+' identifier '+item.identifier+' in '+match.path+' ('+(entry?.reason??'unreviewed path')+')');
  }
 };
 assertReviewedScope(symbols,reviewedToolRecords,path=>path.startsWith('tools/'),'tooling');
 assertReviewedScope(nonCode,reviewedNonCodeRecords,()=>true,'non-code');

 // Remaining code outside frontend, top-level tests and tooling: explicit path/count
 // ownership routing from the reconciled native inventory, not migration approval.
 const reviewedOtherCodeRecords=[
  ["docs/matches/scoreboard-pilot-v1.html","hexadecimal color validation regex",[["~M-f",1]]],
  [".github/workflows/manual-cloudflare-dev-preview.yml","Phase 3 CI artifact, environment or seed contract",[["~L-cloudflare-preview-package",2],["~L-response",5],["~L-wrangler",2]]],
  [".github/workflows/ci-diagnostics.yml","Retained CI report and deterministic seed contracts",[["~L-ci-arti~Lcts",19],["~L-official-trial-01",8]]],
  [".github/workflows/ci-periodic-full.yml","Retained FULL report directory contract",[["~L-ci-arti~Lcts",7]]],
  ["backend/src/auth.ts","Phase 4 security or preview transport",[["~L-admin-csrf-v1:",1]]],
  ["backend/src/cc-read-projection.d.mts","currency transport #891/#894",[["X-~U-CC-Denomination",1]]],
  ["backend/src/cc-read-projection.mjs","currency transport #891/#894",[["X-~U-CC-Denomination",1]]],
  ["backend/src/domain/progression/attribute-xp.ts","Phase 4 versioned progression domain",[["~L-progression-draw-v1",1]]],
  ["backend/src/domain/progression/daily-event-admission.ts","Phase 4 versioned progression domain",[["~L-daily-admission-v1",1],["~L-training-player-v1",1]]],
  ["backend/src/domain/progression/daily-event-policy.ts","Phase 4 versioned progression domain",[["~L-daily-manifest-unit-v1",1],["~L-daily-manifest-v1",1],["~L-daily-reconcile-page-v1",1],["~L-daily-reconcile-range-v1",1],["~L-daily-reconcile-unit-v1",1],["~L-daily-reconcile-v1",1]]],
  ["backend/src/domain/progression/natural-development.ts","Phase 4 versioned progression domain",[["~L-natural-rules-v1",1],["~L-progression-baseline-v1",1]]],
  ["backend/src/domain/progression/natural-event-repository.ts","Phase 4 versioned progression domain",[["~L-daily-history-v1",3],["~L-daily-projected-derived-v1",3],["~L-daily-stale-derived-v1",1],["~L-destination-candidate-v2",1],["~L-isolated-joint-event-v1",1],["~L-isolated-natural-event-v1",1],["~L-progression-state-v1",1],["~L-training-player-v1",3]]],
  ["backend/src/domain/progression/ordered-daily-club.ts","PC-F1 ordered training candidate and player digest compatibility",[["~L-ordered-destination-training-candidate-v2",1],["~L-training-player-v1",1]]],
  ["backend/src/domain/progression/ordered-daily-members.ts","PC-F1 ordered training player digest compatibility",[["~L-training-player-v1",1]]],
  ["backend/src/domain/progression/ordered-manifest-append.ts","PC-F1 ordered training player digest verification",[["~L-training-player-v1",1]]],
  ["backend/src/domain/progression/private-progression-context.ts","Phase 4 versioned progression domain",[["~L-progression-key-check-v1",1],["~L-progression-ruleset-v1",1]]],
  ["backend/src/domain/progression/private-progression-repository.ts","Phase 4 versioned progression domain",[["~L-progression-baseline-v1",1]]],
  ["backend/src/domain/progression/training-authority.ts","Phase 4 versioned progression domain",[["~L-training-roster-v1",1]]],
  ["backend/src/domain/progression/training-configuration-repository.ts","Phase 4 versioned progression domain",[["~L-destination-training-candidate-v1",1],["~L-training-freeze-v1",1],["~L-training-player-v1",2]]],
  ["backend/src/domain/progression/training-daily.ts","Phase 4 versioned progression domain",[["~L-joint-daily-rules-v1",1]]],
  ["backend/src/environment-pool.ts","hexadecimal regex, not a namespace; Phase 4 security or preview transport",[["~N-F:",1],["~L_player",1],["~L_player_local",1]]],
  ["backend/src/index.ts","Phase 4 security or preview transport",[["X-~U-Expected-Pool",1]]],
  ["backend/src/ordered-training-snapshot-scope.ts","PC-F1 versioned admission digest; preserve protocol identifier",[["~L-daily-admission-v2",1]]],
  ["backend/tests/ordered-daily-club.test.ts","PC-F1 versioned admission and manifest fixtures",[["~L-daily-admission-v2",2],["~L-daily-manifest-unit-v1",1],["~L-daily-manifest-v1",1]]],
  ["backend/tests/ordered-training-snapshot-scope.test.ts","PC-F1 legacy and ordered admission digest compatibility",[["~L-daily-admission-v1",1],["~L-daily-admission-v2",1]]],
  ["backend/src/origin-policy.ts","Phase 4 security or preview transport",[["~L_admin",1],["~L_admin_local",1]]],
  ["backend/src/player-auth.ts","Phase 4 security or preview transport",[["~L-player-csrf-v1:",2]]],
  ["backend/src/players-generation-command.ts","Phase 3 operator or deterministic seed review",[["~L-auto-",1]]],
  ["backend/src/players-generator-core.mjs","Phase 3 operator or deterministic seed review",[["~L-players-01",1]]],
  ["backend/src/public-progression-snapshot.ts","Phase 4 versioned progression baseline digest verification",[["~L-progression-baseline-v1",1]]],
  ["backend/src/preview.ts","Phase 4 security or preview transport",[["X-~U-Source-SHA",1]]],
  ["backend/tests/admin-calendar-command-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/admin-signed-contract-inspection-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/auth-boundaries-runtime.test.ts","Phase 4 security or preview transport",[["~L_admin_local",1],["~L_player_local",2]]],
  ["backend/tests/auth-runtime.test.ts","Phase 4 security or preview transport",[["~L_admin_local",3],["~L_player_local",1]]],
  ["backend/tests/club-licenses-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",4]]],
  ["backend/tests/coach-financial-exit-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/daily-progression-full-rehearsal.mts","retired scale opt-in rejection",[["~U_DAILY_SCALE_CLUBS",1],["~U_RUN_DAILY_PROGRESSION_SCALE",1],["~U_RUN_PUBLIC_PROGRESSION_READ_SCALE",1]]],
  ["backend/tests/fixtures/unified-admin-http.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/fixtures/unified-operator.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/hosted-preview-runtime.test.ts","Phase 3 protected route denial fixtures",[["X-~U-Source-SHA",4],["__~L_dev__",1],["__~L_match_engine__",1]]],
  ["backend/tests/http-public-runtime.test.ts","Phase 4 security or preview transport",[["~L_admin_local",1],["~L_player_local",1]]],
  ["backend/tests/natural-development.test.ts","Phase 4 versioned progression domain",[["~L-progression-baseline-v1",1]]],
  ["backend/tests/opening-world-full-rehearsal.mts","retired rehearsal opt-in rejection",[["~U_RUN_OPENING_WORLD_FULL_REHEARSAL",1]]],
  ["backend/tests/origin-policy.test.ts","Phase 4 security or preview transport",[["~L_admin",1],["~L_admin_local",1]]],
  ["backend/tests/player-auth-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",9]]],
  ["backend/tests/player-club-contracts-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/player-portrait-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["backend/tests/players-generation-runtime.test.ts","Phase 3 operator or deterministic seed review; Phase 4 security or preview transport",[["~L-auto-",2],["~L_player_local",1]]],
  ["backend/tests/preview-package.test.mts","Phase 3 protected route denial fixtures; Phase 4 security or preview transport",[["__~L_dev__",1],["__~L_match_engine__",1],["x-~L-source-sha",1]]],
  ["backend/tests/private-progression-runtime.test.ts","Phase 4 versioned progression domain",[["~L-progression-baseline-v1",1]]],
  ["backend/tests/public-player-detail-runtime.test.ts","currency transport #891/#894",[["X-~U-CC-Denomination",1]]],
  ["backend/tests/public-players-directory-runtime.test.ts","currency transport #891/#894",[["X-~U-ARC-Denomination",1],["X-~U-CC-Denomination",1]]],
  ["backend/tests/http-contract-runtime.test.ts","#1007 compatible cookie reader rejection fixtures",[["~L_player",1],["~L_player_local",1]]],
  ["backend/tests/shared-nonproduction-pool-runtime.test.ts","#1007 compatible pool marker validation and rejection fixtures",[["X-~U-Expected-Pool",4]]],
  ["backend/tests/shared-nonproduction-runtime.test.ts","Phase 4 security or preview transport",[["X-~U-Expected-Pool",5],["~L_player",4],["~L_player_local",3]]],
  ["backend/tests/training-foundation.test.ts","Phase 4 versioned progression domain",[["~L-progression-baseline-v1",1]]],
  ["backend/tests/training-persistence-runtime.test.ts","Phase 4 authenticated Training persistence fixtures",[["~L_player_local",7]]],
  ["backend/tests/worker-runtime.test.ts","Phase 4 security or preview transport",[["~L_player_local",1]]],
  ["match-engine/src/universal-ball-readiness.mjs","Phase 3 operator or deterministic seed review",[["~L-universal-ball-research",1]]],
  ["match-engine/tests/core.test.mjs","Phase 3 operator or deterministic seed review",[["~L-replay-01",1]]],
  ["match-engine/tests/lab-route.test.mjs","Phase 3 protected route or storage compatibility",[["__~L_match_engine__",4],["~L-nav01-expanded",1]]],
  ["match-engine/tests/small-sided-lab.test.mjs","retired research opt-in rejection",[["~U_MATCH_ENGINE_DEEP_RESEARCH",1]]]
 ];
 const phase2bFrontend=path=>path.startsWith('assets/')||path.startsWith('templates/')||(!path.startsWith('tests/')&&!path.startsWith('docs/')&&path.endsWith('.html'));
 assertReviewedScope(symbols,reviewedOtherCodeRecords,path=>!phase2bFrontend(path)&&!path.startsWith('tests/')&&!path.startsWith('tools/'),'remaining code');
 for(const item of symbols.identifiers)for(const match of item.matches){
  if(!phase2bFrontend(match.path))continue;
  const allowed=phase2bAllowed.get(item.identifier);
  assert.ok(allowed&&match.occurrences<=(allowed.paths.get(match.path)??0),'Unclassified Phase 2B frontend identifier '+item.identifier+' in '+match.path);
 }
 for(const item of nonCode.identifiers)for(const match of item.matches){
  assert.ok(!['clubs/_shared/identity.json','clubs/_shared/manifest.json'].includes(match.path),'Retired flag identifier '+item.identifier+' in '+match.path);
 }
 // Injected browser probes are local to the test harness; no app aliases needed.
 for(const path of ["tests/admin-world-lifecycle-browser.mjs","tests/club-api-bfcache-browser.mjs","tests/theme-browser.test.mjs","tests/player-transport-734-browser.mjs","tests/shared-shell-734-browser.mjs"])assert.doesNotMatch(read(path),/\\b__fa[A-Z][A-Za-z0-9_]*\\b/);

 // All three shared World globals are fully retired, with no compatibility aliases.
 for(const suffix of ['CalendarModel','ClockAdapter','State']){
  const identifier='fa'+'World'+suffix;
  assert.equal(symbols.identifiers.some(value=>value.identifier===identifier),false,identifier+' must not remain in tracked sources');
 }

});

// Exercise the exact NUL-path / newline-token format from git grep -o -z,
// including repeated references, generated consumers and fail-closed parsing.
test('brand identifier inventory groups exact tokens and tracked consumers',async()=>{
 const {summarizeIdentifierMatches}=await import('../tools/brand-namespace-audit.mjs');
 const head='a'.repeat(40),paths=['assets/sample.js','clubs/_shared/index.html','tests/example.test.mjs'];
 const row=(path,token)=>head+':'+path+'\0'+token+'\n';
 const output=row(paths[0],'faSample')+row(paths[0],'faSample')+row(paths[1],'faSample')+row(paths[2],'--fa-token')+row(paths[2],'fa:legacy-key:v1');
 const groups=summarizeIdentifierMatches(output,head,paths);
 assert.deepEqual(groups.map(item=>item.identifier),['--fa-token','fa:legacy-key:v1','faSample']);
 assert.equal(groups[2].occurrences,3);
 assert.deepEqual(groups[2].matches,[{path:paths[0],area:'source-review',occurrences:2},{path:paths[1],area:'rendered-html-review',occurrences:1}]);
 assert.deepEqual(summarizeIdentifierMatches('',head,paths),[]);
 assert.throws(()=>summarizeIdentifierMatches(row('untracked.js','faSample'),head,paths));
 assert.throws(()=>summarizeIdentifierMatches(row(paths[0],'arbitrary source text'),head,paths));
 assert.throws(()=>summarizeIdentifierMatches(output.slice(0,-1),head,paths));
});

// Verify bounded output and exact reconstruction independent of native repository size.
test('brand audit chunks preserve order, count and digest, including empty groups',async()=>{
 const {auditRecordChunks}=await import('../tools/brand-namespace-audit.mjs');
 const {createHash}=await import('node:crypto');
 const records=Array.from({length:31},(_,i)=>['assets/sample-'+i+'-é.mjs',i+1]);
 const chunks=auditRecordChunks('symbol:example',records,300);
 assert.ok(chunks.length>1);
 let start=0;
 for(const chunk of chunks){
  assert.equal(chunk.start,start);
  assert.equal(chunk.total,records.length);
  assert.equal(chunk.digest,createHash('sha256').update(JSON.stringify(records)).digest('hex'));
  assert.ok(Buffer.byteLength(JSON.stringify(chunk),'utf8')<=300);
  start+=chunk.records.length;
 }
 assert.deepEqual(chunks.flatMap(chunk=>chunk.records),records);
 assert.equal(start,records.length);
 assert.deepEqual(auditRecordChunks('empty',[])[0].records,[]);
 assert.throws(()=>auditRecordChunks('oversize',['x'.repeat(1000)]),/exceeds limit/);
});


test('B09b active scroll consumers use the canonical shell viewport',()=>{
 for(const source of ['assets/authoritative-history.mjs','assets/competition-fixtures.js','assets/matches-directory.mjs']){
  const body=read(source);
  assert.ok(body.includes('.fc-shell-content-scroll'),source);
  assert.ok(!body.includes('.'+'fa'+'-shell-content-scroll'),source+' must not query retired shell');
 }
 assert.match(read('assets/app.css'),/\.fc-shell-content-scroll\{[^}]*overflow-y:auto/);
});


test('B09b control radius and profile spacing use defined CSS values',()=>{
 assert.match(read('assets/landing.js'),/border-radius:var\(--fc-radius-control,10px\)/);
 assert.match(read('assets/landing.css'),/--fc-radius-control:10px/);
 assert.match(read('assets/account.css'),/\.app-profile-field\{[^}]*gap:normal\}/);
 assert.ok(!read('assets/account.css').includes('--'+'fa'+'-space-2'));
});


test('B09 positions popup keeps coordinated canonical CSS and DOM classes',()=>{
 const js=read('assets/players-mobile.js'),css=read('assets/app.css');
 for(const suffix of ['cell','layout','visible','more','popup']){
  assert.ok(js.includes('fc-positions-'+suffix));assert.ok(css.includes('.fc-positions-'+suffix));
 }
 assert.ok(!js.includes('fa'+'-positions-'));assert.ok(!css.includes('fa'+'-positions-'));
});

test('brand audit detects private camel and numeric prefixes in tracked files only',async()=>{
 const {inventory,identifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-private-prefix-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 try{
  git('init','-q');
  for(const [name,body] of [
   ['camel.js','__'+'fa'+'RoutesBootstrap __'+'fa'+'RoutesBootstrap'],
   ['numeric.js','__'+'fa'+'03bNodes'],
   ['case.js','__'+'FA'+'RoutesBootstrap\n__'+'Fa'+'9Probe'],
   ['negative.js','__factory\nx__'+'fa'+'RoutesBootstrap\n__fcRoutesBootstrap\n__'+'fa'+'_dev__']
  ])writeFileSync(join(root,name),body+'\n');
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'untracked.js'),'__'+'fa'+'Untracked');
  const result=inventory(root);
  const group=result.groups.find(item=>item.rule==='legacy-private-camel-prefix-review');
  assert.equal(group.count,3);
  assert.deepEqual(group.matches.map(item=>item.path).sort(),['camel.js','case.js','numeric.js']);
  const symbols=identifierInventory(root,result.head);
  assert.deepEqual(symbols.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[
   ['__'+'FA'+'RoutesBootstrap',1,['case.js']],
   ['__'+'Fa'+'9Probe',1,['case.js']],
   ['__'+'fa'+'03bNodes',1,['numeric.js']],
   ['__'+'fa'+'RoutesBootstrap',2,['camel.js']],
   ['__'+'fa'+'_dev__',1,['negative.js']]
  ]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('B17c private browser fixture probes use canonical names without runtime aliases',()=>{
 for(const [path,suffixes] of [
  ['tests/club-pages-browser.test.mjs',['RoutesBootstrap','RuntimeErrors']],
  ['tests/int24-browser-qa.mjs',['03bNodes','03cNodes']]
 ]){
  const source=read(path);
  for(const suffix of suffixes){
   assert.ok(source.includes('__fc'+suffix),path+' canonical probe '+suffix);
   assert.ok(!source.includes('__'+'fa'+suffix),path+' retired probe '+suffix);
  }
 }
});

test('B08c competition identity markers are coordinated across history and player stats',()=>{
 const old='fa'+'-competition-mark',canonical='fc-competition-mark';
 for(const path of ['assets/club-model.js','assets/club-page.css','assets/player-detail.css','assets/player-stats.mjs','tests/club-pages-browser.test.mjs','tests/club-pages.test.mjs']){
  const source=read(path);
  assert.ok(source.includes(canonical),path+' canonical marker');
  assert.ok(!source.includes(old),path+' retired marker');
 }
});

test('non-code namespace inventory is exact-commit, separate from frontend guards',async()=>{
 const {inventory,identifierInventory,nonCodeIdentifierInventory,auditRecordChunks,verifyAuditLog}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,mkdirSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-noncode-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const marker='fa'+'-fixture-marker';
 try{
  git('init','-q');
  mkdirSync(join(root,'docs'));
  mkdirSync(join(root,'backend'));
  for(const [name,body] of [
   ['source.js',marker],
   ['logo.svg','<svg id="'+marker+'" href="#'+marker+'"/>'],
   ['data.json',JSON.stringify({id:marker})],
   ['backend/old.sql','-- '+marker],
   ['docs/old.md',marker],
   ['data.xml','<tag id="'+marker+'"/>'],
   ['data.jsonl',JSON.stringify({id:marker})],
   ['settings.toml','id="'+marker+'"'],
   ['data.csv','id\n'+marker],
   ['notes.txt',marker],
   ['binary.svg',Buffer.from([0,...Buffer.from(marker)])],
   ['canonical.svg','fc-fixture-marker']
  ])writeFileSync(join(root,name),body);
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  const head=git('rev-parse','HEAD').trim();
  writeFileSync(join(root,'logo.svg'),'fc-fixture-marker');
  writeFileSync(join(root,'untracked.json'),JSON.stringify({id:marker}));
  const code=identifierInventory(root,head),nonCode=nonCodeIdentifierInventory(root,head);
  assert.equal(code.head,head);
  assert.equal(nonCode.head,head);
  assert.equal(code.trackedPaths,12);
  assert.equal(nonCode.trackedPaths,12);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences]),[[marker,1]]);
  assert.deepEqual(code.identifiers[0].matches.map(item=>item.path),['source.js']);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences]),[[marker,10]]);
  assert.deepEqual(nonCode.identifiers[0].matches.map(item=>[item.path,item.occurrences]),[
   ['backend/old.sql',1],['data.csv',1],['data.json',1],['data.jsonl',1],['data.xml',1],['docs/old.md',1],['logo.svg',2],['notes.txt',1],['settings.toml',1]
  ]);
  assert.equal(nonCode.identifiers[0].matches.find(item=>item.path==='docs/old.md').area,'documentation-review');
  assert.equal(nonCode.identifiers[0].matches.find(item=>item.path==='backend/old.sql').area,'backend-review');
  // The verifier can distinguish internally valid evidence from exact-checkout evidence.
  const broad=inventory(root,head);
  const groups=broad.groups.map(item=>({name:'rule:'+item.rule,records:item.matches.map(match=>match.path)}));
  groups.push({name:'filenames',records:broad.filenames});
  for(const [prefix,result] of [['symbol:',code],['noncode-symbol:',nonCode]]){
   for(const item of result.identifiers)groups.push({name:prefix+item.identifier,records:item.matches.map(match=>[match.path,match.occurrences])});
  }
  const log=(items,trackedPaths=12)=>{
   const frames=items.flatMap(item=>auditRecordChunks(item.name,item.records));
   const begin={head,trackedPaths,rules:broad.groups.length,identifiers:code.identifiers.length,nonCodeIdentifiers:nonCode.identifiers.length,groups:items.length};
   const end={head,groups:items.length,chunks:frames.length,records:items.reduce((sum,item)=>sum+item.records.length,0)};
   return ['BRAND_AUDIT_V2_BEGIN '+JSON.stringify(begin),...frames.map(frame=>'BRAND_AUDIT_V2_ITEM '+JSON.stringify(frame)),'BRAND_AUDIT_V2_END '+JSON.stringify(end)].join('\n');
  };
  const genuine=log(groups);
  assert.deepEqual(verifyAuditLog(genuine,head,root),verifyAuditLog(genuine,head));
  const altered=groups.map(item=>item.name==='symbol:'+marker?{...item,records:[['source.js',2]]}:item);
  assert.doesNotThrow(()=>verifyAuditLog(log(altered),head));
  assert.throws(()=>verifyAuditLog(log(altered),head,root),/checkout records/);
  const untracked=groups.map(item=>item.name==='symbol:'+marker?{...item,records:[['untracked.json',1]]}:item);
  assert.doesNotThrow(()=>verifyAuditLog(log(untracked),head));
  assert.throws(()=>verifyAuditLog(log(untracked),head,root),/checkout records/);
  assert.doesNotThrow(()=>verifyAuditLog(log(groups,13),head));
  assert.throws(()=>verifyAuditLog(log(groups,13),head,root),/checkout metadata/);
  assert.throws(()=>verifyAuditLog(genuine,head,join(root,'missing')));
 }finally{rmSync(root,{recursive:true,force:true});}
});


test('B14a Transfers free-agent presentation and skeleton animation use canonical names',()=>{
 const css=read('assets/transfers-page.css'),runtime=read('assets/transfers-page.mjs');
 for(const suffix of ['free-agent','free-agent-mark','muted']){
  const marker='fc-transfers-'+suffix;
  assert.ok(css.includes('.'+marker+'{'),marker+' CSS selector');
  assert.ok(runtime.includes("'"+marker+"'"),marker+' runtime consumer');
  assert.ok(!css.includes('fa'+'-transfers-'+suffix),marker+' retired CSS selector');
  assert.ok(!runtime.includes('fa'+'-transfers-'+suffix),marker+' retired runtime consumer');
 }
 assert.ok(css.includes('animation:fc-transfers-pulse 1.2s ease-in-out infinite alternate'));
 assert.ok(css.includes('@keyframes fc-transfers-pulse{to{opacity:.35}}'));
 assert.ok(!css.includes('fa'+'-transfers-pulse'));
});

test('B17e native audit log verification fails closed on incomplete or corrupted evidence',async()=>{
 const {verifyAuditLog}=await import('../tools/brand-namespace-audit.mjs');
 const {createHash}=await import('node:crypto');
 const head='a'.repeat(40),other='b'.repeat(40);
 const frame=(type,data)=>'2026-12-04T00:00:00Z # BRAND_AUDIT_V2_'+type+' '+JSON.stringify(data);
 const begin=frame('BEGIN',{head,trackedPaths:3,rules:1,identifiers:1,nonCodeIdentifiers:1,groups:4});
 const end=frame('END',{head,groups:4,chunks:5,records:4});
 const item=(name,all,start,rows)=>frame('ITEM',{name,total:all.length,digest:createHash('sha256').update(JSON.stringify(all)).digest('hex'),start,records:rows});
 const rows=[['a.js',1],['b.js',2]],symbol='fa'+'Sample';
 const parts=[begin,item('rule:example',['a.js'],0,['a.js']),item('filenames',[],0,[]),item('symbol:'+symbol,rows,0,rows.slice(0,1)),item('symbol:'+symbol,rows,1,rows.slice(1)),item('noncode-symbol:'+symbol,[['logo.svg',1]],0,[['logo.svg',1]]),end];
 const parse=lines=>verifyAuditLog(['unrelated',...lines,'ok'].join('\n'),head);
 assert.deepEqual(parse(parts),{head,trackedPaths:3,groups:4,chunks:5,records:4});
 assert.throws(()=>verifyAuditLog(parts.join('\n'),other));
 assert.throws(()=>parse(parts.filter((_,i)=>i!==4)));
 assert.throws(()=>parse(parts.map((line,i)=>i===4?line.slice(0,-2):line)));
 assert.throws(()=>parse(parts.map((line,i)=>i===4?line.replace('b.js','c.js'):line)));
 assert.throws(()=>parse(parts.map((line,i)=>i===4?line.replace('b.js','a.js'):line)));
 assert.throws(()=>parse(parts.map((line,i)=>i===4?line.replace('"start":1','"start":0'):line)));
 assert.throws(()=>parse([...parts.slice(0,3),parts[2],...parts.slice(3)]));
 assert.throws(()=>parse([...parts,parts[0]]));
 assert.throws(()=>parse(parts.slice(0,-1)));
 assert.throws(()=>parse(parts.map((line,i)=>i===6?line.replace('"records":4','"records":5'):line)));
 assert.throws(()=>parse(parts.map((line,i)=>i===5?line.replace('noncode-symbol:','symbol:'):line)));
});

test('brand audit retains exact case variants of underscore identifiers for review',async()=>{
 const {identifierInventory,nonCodeIdentifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-underscore-prefix-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const lower='fa'+'_legacy',upper='FA'+'_RUN_2',mixed='Fa'+'_Mixed',other='fA'+'_probe',operator='__'+'fa'+'_dev__';
 try{
  git('init','-q');
  writeFileSync(join(root,'source.js'),[lower,lower,upper,mixed,other,'x'+upper,'fc_legacy',operator].join(' ')+'\n');
  writeFileSync(join(root,'data.json'),JSON.stringify({id:lower}));
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'untracked.js'),'fa'+'_untracked');
  const code=identifierInventory(root),nonCode=nonCodeIdentifierInventory(root,code.head);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),
   [[upper,1,['source.js']],[mixed,1,['source.js']],[operator,1,['source.js']],[other,1,['source.js']],[lower,2,['source.js']]]);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[[lower,1,['data.json']]]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('brand audit retains hyphen and colon namespace case variants for review',async()=>{
 const {identifierInventory,nonCodeIdentifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-separator-case-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const lower='fa'+'-marker',upper='FA'+'-Marker',mixed='Fa'+':Legacy',other='fA'+':probe',data='data-'+'FA'+'-shell',css='--'+'Fa'+'-token',nested='x-'+'fa'+'-other';
 try{
  git('init','-q');
  writeFileSync(join(root,'source.js'),[lower,upper,mixed,other,data,css,upper,'x'+upper,'fc-marker','fc:probe',nested].join(' ')+'\n');
  writeFileSync(join(root,'data.json'),JSON.stringify({id:upper}));
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'untracked.js'),'FA'+'-Untracked');
  const code=identifierInventory(root),nonCode=nonCodeIdentifierInventory(root,code.head);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),
   [[css,1,['source.js']],[upper,2,['source.js']],[mixed,1,['source.js']],[data,1,['source.js']],[other,1,['source.js']],[lower,1,['source.js']],[nested,1,['source.js']]]);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[[upper,1,['data.json']]]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('brand audit retains complete legacy HTTP header identifiers for separate review',async()=>{
 const {identifierInventory,nonCodeIdentifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-header-prefix-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const upper='X-'+'FA'+'-Expected-Pool',lower='x-'+'fa'+'-expected-pool',mixed='X-'+'Fa'+'-Source-SHA',bare='FA'+'-Expected-Pool';
 try{
  git('init','-q');
  writeFileSync(join(root,'source.js'),[upper,lower,mixed,upper,bare,'x-fc-expected-pool'].join(' ')+'\n');
  writeFileSync(join(root,'data.json'),JSON.stringify({header:upper}));
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'untracked.js'),'X-'+'FA'+'-Untracked');
  const code=identifierInventory(root),nonCode=nonCodeIdentifierInventory(root,code.head);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),
   [[bare,1,['source.js']],[upper,2,['source.js']],[mixed,1,['source.js']],[lower,1,['source.js']]]);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[[upper,1,['data.json']]]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('brand audit retains complete private underscore identifiers and excludes embedded tokens',async()=>{
 const {identifierInventory,nonCodeIdentifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-private-underscore-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const lower='__'+'fa'+'_dev__',upper='__'+'FA'+'_DEV__',mixed='__'+'Fa'+'_Mixed__',other='__'+'fA'+'_probe__';
 try{
  git('init','-q');
  writeFileSync(join(root,'source.js'),[lower,upper,mixed,other,'x'+lower,lower+'suffix','__fc_dev__',lower].join(' ')+'\n');
  writeFileSync(join(root,'data.json'),JSON.stringify({id:upper,embedded:'x'+upper}));
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'untracked.js'),'__'+'FA'+'_UNTRACKED__');
  const code=identifierInventory(root),nonCode=nonCodeIdentifierInventory(root,code.head);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),
   [[upper,1,['source.js']],[mixed,1,['source.js']],[other,1,['source.js']],[lower,2,['source.js']]]);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[[upper,1,['data.json']]]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('brand audit retains complete long camelCase identifiers without truncation',async()=>{
 const {identifierInventory,nonCodeIdentifierInventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-long-camel-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const prefix='fa'+'Long',long=prefix+'Segment'.repeat(18),short=prefix+'Short';
 try{
  git('init','-q');
  writeFileSync(join(root,'source.js'),[long,short,long,'x'+long,'fc'+long.slice(2)].join(' ')+'\n');
  writeFileSync(join(root,'data.json'),JSON.stringify({id:long,embedded:'x'+long}));
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  writeFileSync(join(root,'source.js'),short);
  const code=identifierInventory(root),nonCode=nonCodeIdentifierInventory(root,code.head);
  assert.deepEqual(code.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),
   [[long,2,['source.js']],[short,1,['source.js']]]);
  assert.deepEqual(nonCode.identifiers.map(item=>[item.identifier,item.occurrences,item.matches.map(match=>match.path)]),[[long,1,['data.json']]]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('semantic namespace review covers case, fragments, encoded separators and filenames',async()=>{
 const {inventory}=await import('../tools/brand-namespace-audit.mjs');
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const root=mkdtempSync(join(tmpdir(),'fc-brand-semantic-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 const lower='f'+'a', mixed='F'+'a', upper='F'+'A', first='Football', second='Architect';
 try{
  git('init','-q');
  for(const [name,body] of [
   ['camel.js',[mixed+'Route',upper+'Route',lower+'3Nodes','f'+'A'+'9Probe'].join('\n')],
   ['numeric.html',[lower+'404-lang','data-'+lower+'404-locale',lower+'404Lang'].join('\n')],
   ['split.js',["'f' + 'a'","'F' + 'A-route'","'f'+'aRoute'"].join('\n')],
   ['array.js',JSON.stringify([first,second])],
   ['encoded.html',['&nbsp;','&#x20;','&#160;','%2D','\\u0020','\\x20'].map(separator=>first+separator+second).join('\n')],
   [mixed+'Route.mjs','canonical'],
   [upper+'-route.js','canonical'],
   [first+'.'+second+'.md','canonical'],
   ['favicon.js','favicon x'+mixed+'Route fcRoute'],
   ['negative.js',"'f'+'c' "+JSON.stringify([first,'Conductor'])],
   ['binary.js',Buffer.from([0,...Buffer.from(mixed+'Route')])]
  ])writeFileSync(join(root,name),body);
  git('add','.');
  git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','-c','commit.gpgsign=false','commit','-qm','fixture');
  const head=git('rev-parse','HEAD').trim();
  writeFileSync(join(root,'camel.js'),'canonical');
  writeFileSync(join(root,'untracked.js'),mixed+'Route');
  const result=inventory(root,head);
  const hits=rule=>result.groups.find(group=>group.rule===rule).matches.map(match=>match.path).sort();
  assert.equal(result.head,head);
  assert.equal(result.trackedPaths,11);
  assert.deepEqual(hits('legacy-mixed-camel-review'),['camel.js','numeric.html']);
  assert.deepEqual(hits('legacy-numeric-prefix-review'),['camel.js','numeric.html']);
  assert.deepEqual(hits('legacy-404-namespace-review'),['numeric.html']);
  assert.deepEqual(hits('legacy-split-letter-prefix-review'),['split.js']);
  assert.deepEqual(hits('legacy-brand-array-fragment-review'),['array.js']);
  assert.deepEqual(hits('legacy-brand-encoded-separator-review'),['encoded.html']);
  assert.deepEqual([...result.filenames].sort(),[upper+'-route.js',mixed+'Route.mjs',first+'.'+second+'.md'].sort());
  assert.ok(result.groups.every(group=>group.count===group.matches.length));
 }finally{rmSync(root,{recursive:true,force:true});}
});
