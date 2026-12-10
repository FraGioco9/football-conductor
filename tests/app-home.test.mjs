import { publicRequestFile } from "../tools/publication-guard.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync, readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {runInNewContext} from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const paths = {
  dashboard: "dashboard/index.html",
  calendar: "calendar/index.html",
  settings: "settings/index.html"
};
const pages = Object.fromEntries(Object.entries(paths).map(([name,path]) => [name,read(path)]));
const css = read("assets/app.css");
const js = read("assets/app.js");

test("HOME-01 uses canonical static pages rather than legacy hash routing", () => {
  const expectedLinks = {
    dashboard: ["/dashboard","/calendar","/settings"],
    calendar: ["/dashboard","/calendar","/settings"],
    settings: ["/dashboard","/calendar","/settings"]
  };
  for (const [page,markup] of Object.entries(pages)) {
    assert.match(markup, /class="fc-career-shell"/);
    assert.match(markup, /class="fc-shell-sidebar"/);
    assert.match(markup, /class="fc-shell-topbar"/);
    assert.match(markup, /id="app-calendar"/);
    assert.match(markup, /id="app-nav-world-title"/);
    assert.match(markup, /id="app-nav-divisions"/);
    assert.match(markup, /id="app-settings"/);
    assert.match(markup, /id="app-divisions"/);
    const [dashboardLink,calendarLink,settingsLink] = expectedLinks[page];
    assert.ok(markup.includes('id="app-nav-dashboard" href="'+dashboardLink+'"'));
    assert.ok(markup.includes('id="app-nav-calendar" href="'+calendarLink+'"'));
    assert.ok(markup.includes('id="app-nav-settings" href="'+settingsLink+'"'));
    assert.doesNotMatch(markup, /#calendar|#settings|app-nav-general-title/);
    assert.doesNotMatch(markup, /class="app-continue"/);
    // Inline first-paint code also references aria-current; count actual
    // static elements, not the JavaScript string literals.
    const staticMarkup=markup.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    assert.equal((staticMarkup.match(/<a\b[^>]*aria-current="page"[^>]*>/g) || []).length,1);
    assert.match(staticMarkup,new RegExp('id="app-nav-'+page+'"[^>]*aria-current="page"'));
  }
  assert.doesNotMatch(js, /#calendar|#settings|hashchange|window\.location\.hash|location\.replace/);
  for(const route of ["calendar","settings","dashboard"])
    assert.ok(js.includes('path === "/'+route+'"'),route);
});

test("HOME-01 all three standalone pages resolve icons, scripts, CSS and destination links", () => {
  for (const [page,path] of Object.entries(paths)) {
    const markup = pages[page];
    const base = new URL("../"+path,import.meta.url);
    for (const [,target] of markup.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (target.startsWith("#")) continue;
      const file = new URL("../"+publicRequestFile(new URL(target,"https://fa.invalid/"+path).pathname),import.meta.url);
      assert.ok(existsSync(fileURLToPath(file)),page+": missing "+target);
    }
    assert.match(markup, /assets\/brand\/symbol-dark\.svg/);
    assert.match(markup, /assets\/brand\/favicon-32\.png/);
    assert.match(markup, /assets\/app\.js/);
    assert.match(markup, /assets\/app\.css/);
    assert.match(markup, /assets\/landing\.js/);
    assert.match(markup, /assets\/landing\.css/);
  }
});

test("HOME-01 has one global title and spacing system, with no page pretitle or subtitle", () => {
  for (const [view,markup] of Object.entries(pages)) {
    assert.doesNotMatch(markup,/class="app-eyebrow"|class="app-intro"/);
    assert.match(markup, /<main class="app-main" id="main-content" tabindex="-1">/);
    for (const label of ["dashboard","calendar","settings","divisions"]) {
      assert.match(markup,new RegExp('<h1 class="app-page-title" id="'+label+'-title"'));
    }
    assert.match(markup,new RegExp('<section id="app-'+view+'"[^>]*aria-labelledby="'+view+'-title"(?![^>]*hidden)'));
    assert.equal((markup.match(/class="app-page-title"/g)||[]).length,4);
  }
  for(const token of ["--app-page-pad-inline","--app-page-pad-top","--app-page-pad-bottom","--app-page-section-gap","--app-page-title-size"]) {
    assert.ok(css.includes(token),token);
  }
  assert.match(css,/\.app-main\{width:100%;max-width:none/);
  assert.match(css,/\.app-view>\.app-page-title(?:,[^{]+)?\{[^}]*text-align:left/);
  assert.match(css,/\.app-panels\{[^}]*margin-top:var\(--app-page-section-gap\)/);
  assert.match(css,/\.app-calendar-empty\{[^}]*margin-top:var\(--app-page-section-gap\)/);
  assert.match(css,/\.app-settings-grid\{[^}]*margin-top:var\(--app-page-section-gap\)/);
  assert.doesNotMatch(css,/\.app-eyebrow|\.app-intro/);
});

test("NAV-PERSIST-01 all app pages share one fixed 18px top inset, including Club Detail", () => {
  const sources=readdirSync(new URL("../assets/",import.meta.url),{withFileTypes:true})
    .filter(entry=>entry.isFile()&&entry.name.endsWith(".css"));
  const declarations=sources.flatMap(entry=>
    [...read("assets/"+entry.name).matchAll(/--app-page-pad-top\s*:\s*([^;}]+)/g)]
      .map(match=>({file:entry.name,value:match[1].trim()})));
  assert.deepEqual(declarations,[{file:"app.css",value:"18px"}],
    "page-local or breakpoint styles must never override the shared inset");
  assert.match(css,/\.app-body\{[^}]*--app-page-pad-top:18px[;}]/);
  assert.match(css,/\.app-main\{[^}]*padding:var\(--app-page-pad-top\) var\(--app-page-pad-inline\) var\(--app-page-pad-bottom\)/);
});

test("HOME-02 TOPBAR-B keeps the topbar above the shared inset scroll area", () => {
  assert.match(css,/\.fc-shell-topbar\{position:sticky;top:0;z-index:20;flex-shrink:0;/);
  assert.match(css,/\.fc-shell-sidebar\{[^}]*position:sticky;top:0;z-index:12/);
  assert.match(css,/html\{scroll-padding-top:72px\}/);
  assert.match(css,/@media\(max-width:720px\)\{\s*html\{scroll-padding-top:66px\}/);
  assert.doesNotMatch(css,/\.fc-shell-topbar\{[^}]*overflow(?:-[xy])?:/);
  assert.match(css,/html:has\(>body\.app-body\)\{overflow:hidden;scrollbar-gutter:auto\}/);
  assert.match(css,/\.app-body\{[^}]*height:100dvh;overflow:hidden;/);
  assert.match(css,/\.fc-career-shell\{[^}]*height:100dvh;overflow:hidden\}/);
  assert.match(css,/\.fc-shell-workspace\{[^}]*height:100%;overflow:hidden\}/);
  assert.match(css,/\.fc-shell-content-scroll\{[^}]*min-height:0;overflow-y:auto;[^}]*scrollbar-width:thin;/);
  assert.match(css,/\.fc-shell-content-scroll::-webkit-scrollbar-track\{background:transparent\}/);
  for (const markup of Object.values(pages)) {
    assert.match(markup,/<header class="fc-shell-topbar">/);
    assert.match(markup,/<\/header>\s*<div class="fc-shell-content-scroll">\s*<main class="app-main"/);
    assert.match(markup,/<\/main>\s*<footer class="app-footer">[^]*?<\/footer>\s*<\/div>\s*<\/div>/);
    assert.match(markup,/<main class="app-main" id="main-content" tabindex="-1">/);
    assert.doesNotMatch(markup,/class="app-skip"/);
    assert.match(markup,/id="app-search-trigger"/);
  }
});

test("HOME-01 retains bottom Settings sidebar, a clean top bar, and old shell widths", () => {
  for (const markup of Object.values(pages)) {
    const bar = markup.split('<header class="fc-shell-topbar">')[1].split("</header>")[0];
    assert.doesNotMatch(bar,/language-control|site-language|language-trigger/);
    assert.match(bar,/class="fc-shell-club"/);
    assert.match(bar,/class="fc-shell-time"/);
    assert.match(bar,/class="fc-shell-primary"/);
    assert.match(markup,/class="fc-shell-nav-group fc-shell-nav-secondary"/);
    assert.doesNotMatch(markup,/id="app-nav-general-title"/);
    assert.match(markup,/id="app-nav-settings"/);
    assert.match(markup,/id="language-control"/);
    assert.equal((markup.match(/id="language-control"/g)||[]).length,1);
  }
  assert.match(css,/\.fc-shell-nav\{display:flex;flex:1 1 auto/);
  assert.match(css,/\.fc-shell-nav-secondary\{margin-top:auto/);
  for(const width of [210,180,58,52]) {
    assert.match(css,new RegExp("grid-template-columns:"+width+"px minmax"));
  }
  assert.match(css,/\.app-panels,\.app-settings-grid\{grid-template-columns:1fr\}/);
  assert.doesNotMatch(css.replace(/\.app-world-form-tooltip\{[^}]*\}/g,""),/overflow-x:\s*hidden/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});

test("HOME-01 keeps five localized language options only in Settings and does not fake gameplay", () => {
  for(const markup of Object.values(pages)) {
    for (const lang of ["en","de","es","fr","it"]) {
      assert.match(markup,new RegExp('data-language="'+lang+'"'));
      assert.match(js,new RegExp('(?:^|\\s)'+lang+': \\{'));
    }
    assert.match(markup,/id="app-language-heading"/);
    assert.match(markup,/id="app-theme-heading"/);
    assert.doesNotMatch(markup,/id="app-career-heading"/);
    assert.doesNotMatch(markup,/id="app-data-heading"/);
    assert.doesNotMatch(markup,/id="app-about-heading"/);
  }
  assert.doesNotMatch(js,/indexedDB|fetch\(|localStorage\.setItem|simulateMatch/);
  assert.doesNotMatch(pages.settings,/data-settings-admin|data-admin-settings|admin-settings\.js/);
  assert.doesNotMatch(pages.settings,/data-action="(?:import|export|delete-career)"/);
});

function simulateApp(pathname,fragment="") {
  const page = pathname.includes("/calendar") ? "calendar" : pathname.includes("/settings") ? "settings" : "dashboard";
  const markup = pages[page];
  const nodes = {};
  const translated = [...markup.matchAll(/data-app-i18n="([^"]+)"/g)].map(([,key]) => ({
    dataset:{appI18n:key},textContent:""
  }));
  const labeled = [...markup.matchAll(/data-app-aria="([^"]+)"/g)].map(([,key]) => ({
    dataset:{appAria:key},attributes:{},
    setAttribute(key,value){this.attributes[key]=value;}
  }));
  for(const id of ["app-dashboard","app-calendar","app-settings","app-nav-dashboard","app-nav-calendar","app-nav-settings"]) {
    const classes = new Set();
    nodes[id] = {
      hidden:false,attributes:{},
      classList:{toggle(key,value){if(value)classes.add(key);else classes.delete(key);},
                 contains(key){return classes.has(key);}},
      setAttribute(key,value){this.attributes[key]=value;},
      removeAttribute(key){delete this.attributes[key];}
    };
  }
  const clockFull={textContent:""},clockShort={textContent:""},clockLink={attributes:{},setAttribute(k,v){this.attributes[k]=v;}};
  const document = {
    title:"",documentElement:{lang:"en",dataset:{}},
    querySelectorAll(selector){return selector==="[data-app-i18n]"?translated:selector==="[data-app-aria]"?labeled:selector===".fc-shell-date-full"?[clockFull]:selector===".fc-shell-date-short"?[clockShort]:selector===".fc-shell-time"?[clockLink]:[];},
    getElementById(id){return nodes[id]??null;}
  };
  const window = {location:{pathname,hash:fragment},addEventListener(){}};
  let changed;
  class MutationObserver {
    constructor(callback){changed=callback;}
    observe(target,options){
      assert.equal(target,document.documentElement);
      assert.deepEqual(Array.from(options.attributeFilter),["lang"]);
    }
  }
  runInNewContext(js,{document,window,MutationObserver},{timeout:2000});
  return {nodes,translated,labeled,document,window,changed,clockFull,clockShort,clockLink};
}

test("HOME-01 selects the actual page from pathname, including after refresh and unrelated URL fragments", () => {
  const locations=[
    ["/dashboard/","dashboard"],["/dashboard","dashboard"],["/calendar/","calendar"],["/settings/","settings"],
    ["/calendar","calendar"],["/settings","settings"]
  ];
  for(const [path,current] of locations) {
    const app=simulateApp(path);
    for(const name of ["dashboard","calendar","settings"]) {
      assert.equal(app.nodes["app-"+name].hidden,name!==current);
      assert.equal(app.nodes["app-nav-"+name].attributes["aria-current"],name===current?"page":undefined);
    }
    // Fragments are not application routes. Existing section anchors remain supported.
    const fragmentApp=simulateApp(path,"#world-heading");
    assert.equal(fragmentApp.nodes["app-"+current].hidden,false);
  }
  // Former hashes are ignored, not redirected or treated as routes.
  assert.equal(simulateApp("/dashboard/","#calendar").nodes["app-dashboard"].hidden,false);
  assert.equal(simulateApp("/dashboard/","#settings").nodes["app-dashboard"].hidden,false);
});

test("HOME-01 translates all three page titles across five supported languages", () => {
  const titles={
    dashboard:{en:"Dashboard",de:"Dashboard",es:"Panel",fr:"Tableau de bord",it:"Dashboard"},
    calendar:{en:"Calendar",de:"Kalender",es:"Calendario",fr:"Calendrier",it:"Calendario"},
    settings:{en:"Settings",de:"Einstellungen",es:"Ajustes",fr:"Paramètres",it:"Impostazioni"}
  };
  for (const [view,labels] of Object.entries(titles)) {
    const app=simulateApp("/"+view+"/");
    for(const [lang,title] of Object.entries(labels)) {
      app.document.documentElement.lang=lang;
      app.changed();
      assert.equal(app.document.title,title+" — Football Conductor");
      assert.ok(app.translated.some(x=>x.dataset.appI18n===view&&x.textContent===title));
      assert.ok(app.labeled.some(x=>x.dataset.appAria==="timeLabel"&&x.attributes["aria-label"]));
    }
  }
});


test("HOME-02 obsolete application entry point is absent",()=>{
  assert.equal(existsSync(new URL("../app/index.html",import.meta.url)),false);
  assert.match(read("dashboard/index.html"),/id="app-dashboard"/);
});


test("A11Y-NO-SKIP-01: skip link is absent without disturbing accessible landmarks",()=>{
 const competitionDir=new URL("../competitions/",import.meta.url);
 const generated=["competitions/index.html",...readdirSync(competitionDir,{withFileTypes:true}).filter(item=>item.isDirectory()).map(item=>"competitions/"+item.name+"/index.html")];
 for(const path of generated)assert.doesNotMatch(read(path),/class="app-skip"|data-app-i18n="skip"|Skip to main content/,path);
 for(const markup of Object.values(pages)){
  assert.doesNotMatch(markup,/class="app-skip"|data-app-i18n="skip"|Skip to main content/);
  assert.equal((markup.match(/id="main-content"/g)||[]).length,1);
  assert.match(markup,/<main class="app-main" id="main-content" tabindex="-1">/);
    if(markup===pages.dashboard){
      assert.doesNotMatch(markup,/id="career-status-heading"/);
      for(const id of ["dashboard-recent-heading","dashboard-next-heading","dashboard-events-heading"])
        assert.match(markup,new RegExp('id="'+id+'"'));
    }else assert.match(markup,/id="career-status-heading"/);
  assert.match(markup,/id="world-heading"/);
  assert.match(markup,/id="app-language-heading"/);
  assert.match(markup,/id="app-search-heading" class="sr-only"/);
 }
 assert.doesNotMatch(css,/\.app-skip/);
 assert.doesNotMatch(js,/\bskip:"(?:Skip to main content|Zum Hauptinhalt springen|Saltar al contenido principal|Aller au contenu principal|Vai al contenuto principale)"/);
});

test("ENG-ALL-ENGLISH-01 localizes the app brand accessibility label", () => {
  for (const markup of Object.values(pages)) {
    assert.match(markup, /aria-label="Football Conductor home" data-app-aria="brandHome"/);
    assert.equal((markup.match(/data-app-aria="brandHome"/g) || []).length, 1);
  }
  for (const label of [
    "Football Conductor home", "Football Conductor – Startseite",
    "Inicio de Football Conductor", "Accueil de Football Conductor",
    "Home di Football Conductor"
  ]) assert.ok(js.includes('brandHome:"' + label + '"'));
  assert.match(js, /node\.setAttribute\("aria-label", strings\[node\.dataset\.appAria\]\)/);
});

test("CLEAN-OPT generated app shells match checked-in HTML across LF/CRLF checkouts", () => {
  const generator = fileURLToPath(new URL("../tools/generate-app-pages.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [generator, "--check"], {encoding:"utf8"});
  assert.match(output, /Static HTML matches checked-in pages: 22\/22/);
  assert.match(output, /neutral snapshot structurally audited/);
});

test("APP-HOST-URL-01: production app subdomain and local static preview routes",()=>{
 const source=read("assets/app.js");
 const match=source.match(/  function appHref\(route\) \{[\s\S]*?\n  \}/);
 assert.ok(match,"shared app URL resolver exists");
 const resolve=(hostname,pathname,protocol="https:")=>
  runInNewContext(match[0]+"\nappHref("+JSON.stringify(pathname)+")",
   {document:{documentElement:{dataset:{}}},window:{location:{hostname,protocol}}});
 for(const [host,path,expected] of [
  ["football.example","/dashboard/","https://app.football.example/dashboard"],
  ["www.football.example","/competitions/it-1","https://app.football.example/competitions/it-1"],
  ["app.football.example","/competitions/it-1","/competitions/it-1"],
  ["app.football.example","/settings#app-language-heading","/settings#app-language-heading"],
  ["localhost","/competitions/it-1","/competitions/it-1"],
  ["localhost","/competitions/it-1/?season=2&view=fixtures#matchday","/competitions/it-1?season=2&view=fixtures#matchday"],
  ["football.example","/settings/#app-language-heading","https://app.football.example/settings#app-language-heading"],
  ["localhost","/settings/?next=/guide/#section/","/settings?next=/guide/#section/"],
  ["football.example","/settings/?next=/guide/#section/","https://app.football.example/settings?next=/guide/#section/"],
  ["192.168.1.90","/calendar","/calendar"],
  ["football-architect.vercel.app","/calendar","/calendar"]
 ]) assert.equal(resolve(host,path),expected,host);
});


test("SITE-HOST-URL: app-subdomain links preserve a bare origin, queries and fragments",()=>{
 const match=js.match(/  function siteHref\(path\) \{[\s\S]*?\n  \}/);
 assert.ok(match);
 const resolve=path=>runInNewContext(match[0]+"\nsiteHref("+JSON.stringify(path)+")",
  {document:{documentElement:{dataset:{}}},window:{location:{hostname:"app.football.example",protocol:"https:"}}});
 assert.equal(resolve("/"),"https://football.example");
 assert.equal(resolve("/guide/"),"https://football.example/guide");
 assert.equal(resolve("/guide/?lang=it#clubs"),"https://football.example/guide?lang=it#clubs");
 assert.equal(resolve("/guide/?next=/clubs/#section/"),"https://football.example/guide?next=/clubs/#section/");
});

test("COMPETITION-LINK: DEV season metadata preserves canonical division path",()=>{
 const hrefs={href:"/competitions/it-1?season=1&view=standings","data-dev-latest-season":"2"};
 const card={getAttribute:key=>hrefs[key],setAttribute:(key,value)=>{hrefs[key]=value;}};
 const registryCode=read("assets/routes-registry.js");
 const code=["appHref","siteHref","rewriteAppLinks"].map(name=>{
  const match=js.match(new RegExp("  function "+name+"\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}"));
  assert.ok(match,name);return match[0];
 }).join("\n");
 runInNewContext(registryCode+"\n"+code+"\nrewriteAppLinks()",{
  window:{location:{hostname:"localhost",protocol:"http:",href:"http://localhost/dashboard"}},URL,links:{},
  document:{documentElement:{dataset:{}},querySelectorAll:selector=>selector==="a.app-division-card"?[card]:[]}
 });
 assert.equal(hrefs.href,"/competitions/it-1/standings");
 const cup={href:"/competitions/int-1/standings","data-dev-latest-season":"4"};
 card.getAttribute=key=>cup[key];card.setAttribute=(key,value)=>{cup[key]=value;};
 runInNewContext(registryCode+"\n"+code+"\nrewriteAppLinks()",{window:{location:{hostname:"localhost",protocol:"http:",href:"http://localhost/dashboard"}},URL,links:{},document:{documentElement:{dataset:{}},querySelectorAll:selector=>selector==="a.app-division-card"?[card]:[]}});
 assert.equal(cup.href,"/competitions/int-1/standings");
});

test("PAGE-DASH-01 serves a compact verified world overview",()=>{
 const generator=read("tools/generate-app-pages.mjs"),source=read("templates/dashboard-overview.html"),client=read("assets/dashboard-overview.mjs");
 assert.match(generator,/templates\/dashboard-overview\.html/);
 assert.match(generator,/page\.name==="dashboard"/);
 assert.match(pages.dashboard,/id="app-dashboard" class="app-view fc-dashboard-overview"/);
 for(const key of ["recent","next","events"])assert.match(source,new RegExp('data-dash-list="'+key+'"'));
 for(const key of ["season","day","phase"])assert.match(source,new RegExp('data-dash-value="'+key+'"'));
 assert.match(source,/href="\/matches"/);
 assert.match(source,/href="\/calendar"/);
 assert.doesNotMatch(source,/href="\/competitions\//);
 assert.doesNotMatch(source,/href="\/guide"/);
 assert.doesNotMatch(client,/fetch\(\s*["']\/api\/world/);
 assert.match(client,/\/api\/matches\?season=/);
});
test("PAGE-DASH-01 official day window and receipt-gated matches",async()=>{
 const {chooseDashboardDays,validDashboardDirectory,pickDashboardMatches}=await import("../assets/dashboard-overview.mjs");
 const days=Array.from({length:56},(_,i)=>({day:i+1,events:[13,15,16,20,25,55].includes(i+1)?[{}]:[]}));
 assert.deepEqual(chooseDashboardDays(days,0),[13,15]);
 assert.deepEqual(chooseDashboardDays(days,16),[13,15,16,20]);
 assert.deepEqual(chooseDashboardDays(days,56),[25,55]);
 assert.deepEqual(chooseDashboardDays(days,57),[]);
 const world={generation:"v",revision:3,seasonNumber:2,day:16,phase:"active"};
 const fixture=(matchId,status,result)=>({matchId:String(matchId),competitionId:"IT-1",homeClubId:"IT-1",awayClubId:"IT-2",status,result});
 const completed=fixture(5,"completed",{homeGoals:2,awayGoals:1});
 const next=fixture(6,"scheduled",null);
 const data=(day,fixtures)=>({schemaVersion:1,providerId:"authoritative-world",world,selectedSeason:2,day,publication:"published",fixtures});
 assert.equal(validDashboardDirectory(data(15,[completed]),world,2,15),true);
 assert.equal(validDashboardDirectory(data(20,[next]),world,2,20),true);
 assert.equal(validDashboardDirectory(data(15,[completed]),{...world,revision:4},2,15),false);
 assert.equal(validDashboardDirectory(data(15,[completed,completed]),world,2,15),false);
 assert.equal(validDashboardDirectory(data(15,[fixture(5,"completed",null)]),world,2,15),false);
 assert.equal(validDashboardDirectory(data(20,[fixture(6,"scheduled",{homeGoals:2,awayGoals:0})]),world,2,20),false);
 const picked=pickDashboardMatches([{day:15,publication:"published",fixtures:[completed]},{day:20,publication:"partial",fixtures:[next]},{day:13,publication:"unpublished",fixtures:[completed]}],16);
 assert.deepEqual(picked.recent.map(f=>f.matchId),["5"]);
 assert.deepEqual(picked.next.map(f=>f.matchId),["6"]);
});

test("PAGE-DASH-01 prioritizes Match Centre, a compact world strip and calendar",()=>{
 const source=read("templates/dashboard-overview.html"),client=read("assets/dashboard-overview.mjs"),styles=read("assets/dashboard-overview.css");
 for(const id of ["world-heading","dashboard-events-heading","dashboard-match-centre-heading","dashboard-recent-heading","dashboard-next-heading"])assert.match(source,new RegExp('id="'+id+'"'));
 for(const name of ["fc-dash-statusbar","fc-dash-match-centre","fc-dash-scoreboards","fc-dash-agenda"])assert.match(source,new RegExp(name));
 assert.ok(source.indexOf("fc-dash-match-centre")<source.indexOf("fc-dash-agenda"));
 assert.ok(source.indexOf('data-dash-list="recent"')<source.indexOf('data-dash-list="next"'),"Recent results before upcoming fixtures");
 assert.match(styles,/\.fc-dash-scoreboards\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
 assert.doesNotMatch(source,/fc-dash-club-pair fc-dash-pair-skeleton/);
 assert.doesNotMatch(source,/fc-dash-agenda-placeholder/);
 assert.match(client,/const \{clubs,clubCrests\}=publicClubIdentityCatalog\(\)/);
 assert.match(client,/pair\.append\(clubCrest\(f.homeClubId\),clubCrest\(f.awayClubId\)\)/);
 assert.match(client,/if\(snapshot\?\.worldStatus==='unavailable'\)\{\s*clock\(null\);/);
 assert.match(client,/\}else pendingClock\(\);/);
 assert.equal((source.match(/class="fc-dashboard-placeholder" aria-hidden="true"/g)||[]).length,0,"No unverified match rows at first paint");
 assert.equal((source.match(/class="fc-dashboard-placeholder fc-dash-agenda-placeholder" aria-hidden="true"/g)||[]).length,0,"No unverified calendar rows at first paint");
 assert.match(source,/data-dash-note="world" role="status"/);
 for(const old of ["fc-dash-focus","fc-dash-featured","fc-dash-competitions","fc-dash-progress","fc-dashboard-bottom","data-dash-region="])assert.ok(!source.includes(old),old);
 assert.doesNotMatch(client,/showFeatured|data-dash-featured|data-dash-progress|data-dash-highlight/);
 assert.match(client,/competitionName\(f.competitionId\)/);
 assert.match(styles,/@media\(max-width:680px\)/);
 assert.match(styles,/@media\(max-width:1100px\)/);
 const start=client.indexOf("const glossary=")+"const glossary=".length,end=client.indexOf(";\n",start);
 const words=JSON.parse(client.slice(start,end));
 for(const lang of ["en","de","es","fr","it"])for(const key of ["world","matchCentre","recent","next","calendar","events","noRecent","noNext","unstarted","plannedStatus","division"])assert.ok(words[lang]?.[key],lang+"."+key);
 assert.deepEqual(["en","it","de","es","fr"].map(lang=>words[lang].events),["World calendar","Calendario mondiale","Weltkalender","Calendario mundial","Calendrier mondial"]);
 const guard=read("tools/publication-guard.mjs");
 for(const asset of ["dashboard-overview.mjs","dashboard-overview.css"])assert.match(guard,new RegExp(asset.replace(/\./g,"\\.")));
});

test("NAV-PERSIST-01 Dashboard mounts once and releases page resources before a late response",async()=>{
 const source=read("assets/dashboard-overview.mjs")
  .replace(/^import .*;\s*$/gm,"").replace(/^export /gm,"");
 const observers=[],requests=[],subscribers=new Set();
 const node=()=>Object.assign(new EventTarget(),{innerHTML:"skeleton",textContent:"",hidden:false,children:[],
  setAttribute(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children}});
 const makeRoot=()=>{
  const nodes=new Map();
  return {dataset:{},querySelector(s){if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)},querySelectorAll(){return []}};
 };
 const world={generation:"fixture",revision:1,seasonNumber:1,day:13,phase:"active"};
 let snapshot={worldStatus:"ready",world};
 const win=Object.assign(new EventTarget(),{
  fcWorldState:{get:()=>snapshot,subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn)}},
  fcWorldClockAdapter:{validPublicWorld:()=>true},
  fcWorldCalendarModel:{createSeason:()=>({days:[{day:13,events:[{family:"national",round:1}]}]})}
 });
 const doc={documentElement:{lang:"en"},querySelector:()=>null,createElement:()=>node()};
 const scope={document:doc,window:win,Event,AbortController,Intl,setTimeout,clearTimeout,
  publicClubIdentityCatalog:()=>({clubs:[],clubCrests:{}}),
  MutationObserver:class{constructor(fn){this.fn=fn;this.disconnected=false;observers.push(this)}observe(){}disconnect(){this.disconnected=true}},
  fetch:(url,opts)=>new Promise(resolve=>requests.push({url,signal:opts.signal,resolve}))};
 runInNewContext(source+"\nthis.mount=mountDashboard;",scope);
 const first=makeRoot(),dispose=scope.mount(first);
 try{
  assert.equal(scope.mount(first),dispose);
  assert.equal(subscribers.size,1);assert.equal(observers.length,1);assert.equal(requests.length,1);
  const oldUpdate=[...subscribers][0],oldObserver=observers[0];
  dispose();dispose();
  assert.equal(requests[0].signal.aborted,true);
  assert.equal(subscribers.size,0);assert.equal(oldObserver.disconnected,true);
  const before=first.querySelector('[data-dash-note="world"]').textContent;
  snapshot={worldStatus:"unavailable"};
  oldUpdate(snapshot);oldObserver.fn();win.dispatchEvent(new Event("fc:world-invalidated"));
  first.querySelector('[data-dash-retry]').dispatchEvent(new Event("click"));
  requests[0].resolve({ok:true,json:async()=>({world:{...world,revision:0}})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(first.querySelector('[data-dash-note="world"]').textContent,before);
  assert.equal(requests.length,1);
  snapshot={worldStatus:"ready",world};
  const second=makeRoot(),disposeSecond=scope.mount(second);
  try{
   assert.equal(subscribers.size,1);assert.equal(observers.length,2);assert.equal(requests.length,2);
  }finally{disposeSecond();requests[1]?.resolve({ok:false,status:503})}
  assert.equal(subscribers.size,0);assert.equal(requests[1].signal.aborted,true);
 }finally{dispose();for(const request of requests)request.resolve({ok:false,status:503})}
});

 test("#915 S0-43 compact clock distinguishes confirmed Season 0 from unavailable state",()=>{
  const app=simulateApp("/dashboard");
  const labels={en:"No active season",de:"Keine aktive Saison",es:"Sin temporada activa",fr:"Aucune saison active",it:"Nessuna stagione attiva"};
  for(const [lang,label] of Object.entries(labels)){
    app.document.documentElement.lang=lang;
    for(const source of ["authoritative","dev"]){
      app.window.fcWorldState={get:()=>({source,current:{season:0,day:0}})};
      app.changed();
      assert.equal(app.clockShort.textContent,"S0");
      assert.equal(app.clockFull.textContent,(source==="dev"?"Debug · ":"")+label);
      assert.equal(app.clockLink.attributes["aria-label"],app.clockFull.textContent);
    }
    app.window.fcWorldState={get:()=>({source:"authoritative",current:null,worldStatus:"unavailable"})};
    app.changed();
    assert.equal(app.clockShort.textContent,"—");
    assert.equal(app.clockFull.textContent,"—");
  }
  app.document.documentElement.lang="en";
  app.window.fcWorldState={get:()=>({source:"authoritative",current:{season:1,day:1}})};
  app.changed();
  assert.equal(app.clockShort.textContent,"S1 · D1/56");
  assert.equal(app.clockFull.textContent,"Season 1 · Day 1/56");
 });

 test("#915 S0-43 shared footer uses neutral development status",()=>{
  const expected={"en":"Work in progress","de":"In Entwicklung","es":"En desarrollo","fr":"En développement","it":"In sviluppo"};
  for(const markup of Object.values(pages))assert.ok(markup.includes('data-app-i18n="offline">Work in progress</span>'));
  const app=simulateApp("/dashboard");
  for(const [lang,copy] of Object.entries(expected)){
    app.document.documentElement.lang=lang;app.changed();
    assert.equal(app.translated.find(n=>n.dataset.appI18n==="offline").textContent,copy);
  }
 });

test("Shell clock handoff uses the canonical FC document global and never hydrates world state",()=>{
 const role=read("assets/role-navigation.js");
 assert.match(role,/window\.fcShellClockHint=clockHint/);
 assert.match(js,/const hint=window\.fcShellClockHint;/);
 assert.match(js,/if\(hint&&!useHint\)window\.fcShellClockHint=null/);
 assert.doesNotMatch(role+js,/faShellClockHint/);
 const start=role.indexOf(" const clockKey="),end=role.indexOf(" const words=",start);
 assert.ok(start>=0&&end>start);
 const mount=new Function("doc","window","sessionStorage","location","Date",role.slice(start,end));
 const make=(key,hint)=>{
  const data=new Map([[key,JSON.stringify(hint)]]),full={},short={},window={};
  const doc={documentElement:{lang:"en"},querySelector:q=>q.endsWith("full")?full:short};
  full.removeAttribute=()=>{};
  mount(doc,window,{getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k)},{pathname:"/dashboard"},{now:()=>10000});
  return {data,full,short,window};
 };
 const hint={path:"/dashboard",lang:"en",at:9999,source:"authoritative",full:"Season 3",short:"S3"};
 const canonical=make("fc:shell-clock-handoff:v1",hint);
 assert.deepEqual(canonical.window.fcShellClockHint,hint);assert.equal(canonical.full.textContent,"Season 3");
 assert.equal(canonical.short.textContent,"S3");assert.equal(canonical.data.size,0);
 const legacy=make("fa:shell-clock-handoff:v1",hint);assert.equal(legacy.window.fcShellClockHint,null);assert.equal(legacy.full.textContent,"—");assert.equal(legacy.data.size,1);
 for(const invalid of [{...hint,at:0},{...hint,path:"/other"},{...hint,source:"unknown"},{...hint,lang:"it"}]){
  const rejected=make("fc:shell-clock-handoff:v1",invalid);
  assert.equal(rejected.window.fcShellClockHint,null);assert.equal(rejected.full.textContent,"—");assert.equal(rejected.data.size,0);
 }
});

test('SHELL-CLOCK-SEARCH-NAMESPACE: first-paint and hydrated controls agree on FC selectors',()=>{
 const template=read('templates/app-page.html'),app=read('assets/app.js'),role=read('assets/role-navigation.js');
 const css=read('assets/app.css'),sidebar=read('assets/sidebar-evolution.css');
 for(const name of ['fc-shell-date-full','fc-shell-date-short','fc-shell-time','fc-shell-search']){
  assert.ok(template.includes('class="'+name+'"'));
  assert.ok(css.includes('.'+name));
 }
 for(const name of ['fc-shell-date-full','fc-shell-date-short']){
  assert.ok(role.includes("."+name));
  assert.ok(app.includes("."+name));
 }
 assert.ok(app.includes('.fc-shell-time'));
 assert.ok(sidebar.includes('.fc-shell-time'));
 for(const source of [template,app,role,css,sidebar])assert.doesNotMatch(source,/\bfa-shell-(?:date-full|date-short|time|search)\b/);
});


test('Dashboard, Transfers and World History use only the canonical presentation namespace',()=>{
 for(const path of ["assets/world-history.css","history/index.html","tools/render-world-history.mjs","assets/world-history.js","dashboard/index.html","templates/dashboard-overview.html","assets/dashboard-overview.css","assets/dashboard-overview.mjs","assets/persistent-navigation.mjs","assets/transfers-page.css","templates/transfers-content.html","transfers/index.html","assets/transfers-page.mjs"])
  assert.doesNotMatch(read(path),/\bfa-(?:world-history|dashboard|dash|transfers)(?=-|\b)/,path);
 assert.ok(pages.dashboard.includes(read('templates/dashboard-overview.html').replace(/\r\n/g,'\n').trimEnd()),'Dashboard contains the canonical generated template');
});
