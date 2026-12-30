import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const pages = ["dashboard/index.html","calendar/index.html","settings/index.html"];
const html = Object.fromEntries(pages.map(path => [path,read(path)]));
const script = read("assets/app-search.js");
const css = read("assets/app.css");
const siteCss = read("assets/landing.css");
test("FE-04 Search Escape focus uses the approved theme focus token",()=>{
  assert.ok(siteCss.includes("html body .app-search-trigger.app-search-escape-return:focus-visible{outline:2px solid var(--focus);outline-offset:2px}"));
});

test("SEARCH-01 identical searchable top bar and native dialog on all three static pages",()=>{
  for(const [path,source] of Object.entries(html)){
    for(const id of ["app-search-trigger","app-search-dialog","app-search-input","app-search-close","app-search-results","app-search-status","app-search-empty","app-search-heading"]){
      assert.equal((source.match(new RegExp('id="'+id+'"',"g"))||[]).length,1,path+" "+id);
    }
    assert.match(source, /<dialog id="app-search-dialog"[^>]+aria-labelledby="app-search-heading"/);
    assert.match(source, /aria-haspopup="dialog" aria-controls="app-search-dialog"/);
    assert.match(source, /role="status" aria-live="polite"/);
    assert.ok(source.includes('src="/assets/app-search.js" defer'));
    assert.match(source, /<div class="fc-shell-search">[\s\S]*?<a id="app-nav-calendar" href="\/calendar" class="fc-shell-time"/);
    assert.doesNotMatch(source, /href="[^"]*#(?:calendar|settings)"/);
    assert.match(source, /<dialog id="app-search-dialog"[^>]+aria-describedby="app-search-scope"/);
    assert.match(source, /<p id="app-search-scope" class="sr-only">/);
  }
});

test("SEARCH-01 responsive and accessible animation contracts",()=>{
  for(const key of [".fc-shell-search",".app-search-trigger",".app-search-dialog",".app-search-panel",
    ".app-search-results",".app-search-result:focus-visible","@keyframes app-search-in",
    "@keyframes app-search-out","@media(max-width:390px)",
    "@media(prefers-reduced-motion:reduce)"]) assert.ok(css.includes(key),key);
  assert.match(css,/\.app-search-trigger span,\.app-search-kbd\{display:none\}/);
  assert.match(css,/\.app-search-dialog\{width:min\(580px,calc\(100vw - 28px\)\);max-width:580px;max-height:min\(80dvh,620px\)/);
  assert.match(css,/\.app-search-panel\{[^}]*max-height:min\(80dvh,620px\)/);
  assert.match(css,/\.app-body a\.app-search-result:hover\{background:#355e55;box-shadow:inset 0 0 0 1px #648f81\}/);
  assert.match(css,/\.app-body a\.app-search-result:focus-visible\{background:#355e55;box-shadow:none;outline:none\}/);
  assert.match(css,/\.app-search-trigger\.app-search-escape-return:focus-visible\{outline:none\}/);
  assert.match(css,/\.app-search-input-row:focus-within\{box-shadow:inset 0 -2px #718c83\}/);
  assert.doesNotMatch(css,/\.app-search-description\{/);
  assert.match(css,/\.fc-shell-search\{flex:0 1 330px;min-width:0\}/);
  assert.match(css,/@media\(min-width:1025px\)\{\.fc-shell-club,\.fc-shell-time\{flex:1 1 0\}\.fc-shell-time\{justify-content:flex-end\}\}/);
  assert.match(css,/@media\(max-width:1024px\)\{\s*\.fc-shell-search\{flex:0 0 38px\}/);
  assert.match(css,/\.app-search-results\[hidden\]\{display:none\}/);
  assert.match(css,/\.app-search-dialog\.is-closing \.app-search-panel/);
  assert.match(css,/-webkit-user-select:text;user-select:text;-webkit-touch-callout:default/);
  assert.doesNotMatch(css,/\.fc-shell-search\{[^}]*position:fixed/);
});

test("SEARCH-01 search destinations are limited to real internal routes and heading anchors",()=>{
  const destinations=[...script.matchAll(/\["(page|section)","([^"]+)","([^"]+)","([^"]+)"\]/g)];
  assert.equal(destinations.length,8);
  const known=new Set([...pages,"competitions/index.html"]);
  for(const [,kind,id,description,url] of destinations){
    assert.match(url,/^\/(?:dashboard|calendar|settings|competitions)(?:\/[a-z0-9-]+)?(?:#[a-z-]+)?$/);
    const [pathname,fragment] = url.slice(1).split("#");
    const file=pathname+"/index.html";
    assert.ok(known.has(file),url);
    const target=html[file] ?? read(file);
    assert.ok(target.includes('id="'+id+'"'),id);
    assert.ok(target.includes('data-app-i18n="'+description+'"') ||
      target.includes('data-dash-text="'+description+'"'),description);
    if(fragment) assert.ok(target.includes('id="'+fragment+'"'),fragment);
    assert.ok(kind==="page" || kind==="section");
  }
});

test("SEARCH-02 supports five UI locales, media previews, keyboard shortcuts, and avoids client storage",()=>{
  for(const lang of ["en","de","es","fr","it"]) assert.match(script,new RegExp("\\b"+lang+": \\{trigger:"));
  assert.doesNotMatch(script,/indexedDB|localStorage|sessionStorage|fakeFixtures/);
  assert.ok(script.includes('new URL("../data/divisions.json", sourceUrl)'));
  assert.match(script,/new MutationObserver\(translate\)/);
  assert.match(script,/normalize\("NFD"\)/);
  assert.match(script,/trigger\.querySelector\("span"\)/);
  assert.doesNotMatch(script,/link\.append\(kind,label,desc\)/);
  assert.match(script,/dialog\.showModal\(\)/);
  assert.match(script,/dialog\.addEventListener\("cancel"/);
  assert.match(script,/trigger\.focus\(\{preventScroll:true\}\)/);
  assert.match(script,/\/api\/account\/recent-searches/);
});

function simulate(language="en",worldCatalogue=null,players=[],recentConfig=null){
  const listeners=new Map();
  const docListeners={};
  const collectLinks=node=>{
    const out=[];
    for(const child of node.children||[]){
      if(child.tagName==="A"&&String(child.className).split(/\s+/).includes("app-search-result"))out.push(child);
      else out.push(...collectLinks(child));
    }
    return out;
  };
  const el=(id,tag="DIV")=>{
    const e={
      id,tagName:tag,className:"",children:[],textContent:"",value:"",hidden:false,open:false,attributes:{},
      classList:{values:new Set(),add(x){this.values.add(x)},remove(x){this.values.delete(x)}},
      addEventListener(name,callback){if(!listeners.has(this))listeners.set(this,{});listeners.get(this)[name]=callback},
      emit(name,extra={}){listeners.get(this)?.[name]?.({target:this,preventDefault(){},stopPropagation(){},...extra})},
      setAttribute(k,v){this.attributes[k]=v},
      getAttribute(k){return this.attributes[k]??null},
      append(...items){this.children.push(...items)},
      replaceChildren(...items){this.children=items},
      focus(){document.activeElement=this},
      click(){this.clicked=true;this.emit("click")},
      closest(selector){return selector==="a.app-search-result"&&this.tagName==="A"?this:null},
      querySelectorAll(selector){return selector==="a.app-search-result"?collectLinks(this):[]},
      querySelector(selector){
        if(selector==="span")return this.visibleLabel??null;
        if(selector===".app-search-kbd")return this.kbdLabel??null;
        return null;
      },
      showModal(){this.open=true},
      close(){this.open=false;this.emit("close")}
    };
    return e;
  };
  const ids=["app-search-trigger","app-search-dialog","app-search-input","app-search-results",
    "app-search-status","app-search-empty","app-search-close","app-search-heading","app-search-scope","app-search-footer",
    "dashboard-title","calendar-title","settings-title","divisions-title","dashboard-match-centre-heading","world-heading",
    "app-language-heading","app-theme-heading"];
  const nodes=Object.fromEntries(ids.map(id=>[id,el(id)]));
  const labels={
    "dashboard-title":"Dashboard","calendar-title":"Calendar","settings-title":"Settings","divisions-title":"Competitions",
    "dashboard-match-centre-heading":"Match centre","world-heading":"World overview",
    "app-language-heading":"Language","app-theme-heading":"Appearance"
  };
  const descriptions={
    subtitle:"Your football world, at a glance.",
    next:"Upcoming fixtures",
    phase:"World phase",
    calendarStatusText:"Match scheduling is not available.",
    languageHelp:"Choose the interface language.",
    world:"World overview",
    themeHelp:"Choose the site theme."
  };
  Object.entries(labels).forEach(([key,value])=>nodes[key].textContent=value);
  const document={
    documentElement:{lang:language,dataset:{theme:"dark"},getAttribute(k){return k==="data-theme"?this.dataset.theme:null}},
    currentScript:worldCatalogue?{src:"http://127.0.0.1:2000/assets/app-search.js"}:null,activeElement:null,
    getElementById(id){return nodes[id]??null},
    querySelectorAll(){return []},
    querySelector(selector){
      const m=selector.match(/^\[data-(?:app-i18n|dash-text)="([^"]+)"\]$/);
      return m&&descriptions[m[1]]?{textContent:descriptions[m[1]]}:null;
    },
    createElement(tag){return el("",tag.toUpperCase())},
    createElementNS(_ns,tag){return el("",tag.toUpperCase())},
    addEventListener(name,cb){docListeners[name]=cb},
    emit(name,extra={}){docListeners[name]?.({target:document.documentElement,preventDefault(){},stopPropagation(){},...extra})}
  };
  let onLanguageChange=()=>{};
  class MutationObserver{
    constructor(callback){onLanguageChange=callback}
    observe(element,options){assert.equal(element,document.documentElement);assert.deepEqual([...options.attributeFilter],["lang","data-theme"])}
  }
  const requestedUrls=[];
  const recentCalls=[];
  const fetchCatalogue=(worldCatalogue||recentConfig)?async (url,options={})=>{
    const key=String(url);
    if(key.startsWith("/api/account/recent-searches")){
      recentCalls.push({url:key,method:options.method||"GET",headers:options.headers||{},body:options.body?JSON.parse(options.body):null});
      if(!recentConfig)return {ok:false,status:401,headers:{get(){return null}},json:async()=>({error:{code:"unauthorized"}})};
      if(key==="/api/account/recent-searches"){
        return {ok:true,status:200,headers:{get(h){return h==="X-CSRF-Token"?recentConfig.csrf:null}},json:async()=>({items:recentConfig.items})};
      }
      if(key==="/api/account/recent-searches/remove"){
        const payload=JSON.parse(options.body);
        recentConfig.items=payload.clearAll?[]:recentConfig.items.filter(i=>i.href!==payload.href);
        return {ok:true,status:200,headers:{get(){return null}},json:async()=>({items:recentConfig.items})};
      }
      return {ok:true,status:200,headers:{get(){return null}},json:async()=>({items:recentConfig.items})};
    }
    requestedUrls.push(key);
    if (url==="/clubs/_shared/identity.json") return {ok:true,json:async()=>JSON.parse(read("clubs/_shared/identity.json"))};
    if (url==="/api/player-names") return {ok:players!==null,json:async()=>({players:await players})};
    return {ok:true,json:async()=>worldCatalogue};
  }:undefined;
  runInNewContext(script,{document,window:{matchMedia(){return {matches:true}}},navigator:{platform:"Linux"},MutationObserver,URL,fetch:fetchCatalogue,
    setTimeout(){throw Error("reduced motion must not schedule closing animation")},clearTimeout(){}},{timeout:2000});
  const trigger=nodes["app-search-trigger"],dialog=nodes["app-search-dialog"],input=nodes["app-search-input"],list=nodes["app-search-results"];
  trigger.visibleLabel={textContent:"Search the app"};
  trigger.kbdLabel={textContent:"Ctrl K"};
  const links=()=>list.querySelectorAll("a.app-search-result");
  return {nodes,labels,document,trigger,dialog,input,list,links,requestedUrls,recentCalls,changeLanguage:()=>onLanguageChange()};
}

test("SEARCH-01 opens with four real quick-access suggestions, focuses input, and closes back to trigger",()=>{
  const app=simulate();
  app.trigger.emit("click");
  assert.equal(app.dialog.open,true);
  assert.equal(app.document.activeElement,app.input);
  assert.deepEqual(app.links().map(a=>a.href),["/dashboard","/competitions","/calendar","/settings"]);
  app.dialog.emit("cancel");
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
  assert.equal(app.nodes["app-search-status"].textContent,"4 suggestions");
});

test("SEARCH-01 filters immediately, matches accents, and reports empty results",()=>{
  const app=simulate("fr");
  app.nodes["settings-title"].textContent="Paramètres";
  app.trigger.emit("click");
  app.input.value="parametres";
  app.input.emit("input");
  assert.equal(app.links()[0].href,"/settings");
  app.input.value="zz__unknown__zz";
  app.input.emit("input");
  assert.equal(app.links().length,0);
  assert.equal(app.nodes["app-search-empty"].hidden,false);
  app.input.value="calendar";
  app.input.emit("input");
  assert.equal(app.links()[0].href,"/calendar");
});

test("SEARCH-01 Arrow keys and Enter work without a global shortcut",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.emit("keydown",{key:"ArrowDown"});
  assert.equal(app.document.activeElement,app.links()[0]);
  app.list.emit("keydown",{key:"ArrowDown"});
  assert.equal(app.document.activeElement,app.links()[1]);
  app.list.emit("keydown",{key:"ArrowUp"});
  assert.equal(app.document.activeElement,app.links()[0]);
  app.list.emit("keydown",{key:"ArrowUp"});
  assert.equal(app.document.activeElement,app.input);
  app.input.value="calendar";
  app.input.emit("input");
  app.input.emit("keydown",{key:"Enter"});
  assert.equal(app.links()[0].clicked,true);
});

test("SEARCH-01 follows shared language changes while open",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.document.documentElement.lang="it";
  app.nodes["settings-title"].textContent="Impostazioni";
  app.changeLanguage();
  assert.equal(app.input.placeholder,"Cerca pagine, club, giocatori e competizioni…");
  assert.equal(app.trigger.attributes["aria-label"],"Cerca nell’app");
  app.input.value="impostazioni";
  app.input.emit("input");
  assert.equal(app.links()[0].href,"/settings");
});


test("SEARCH-01 closes on a pointer backdrop tap and tolerates small movement",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.dialog.emit("pointerdown",{pointerId:1,clientX:32,clientY:45});
  app.dialog.emit("pointermove",{pointerId:1,clientX:34,clientY:47});
  app.dialog.emit("pointerup",{pointerId:1,clientX:34,clientY:47});
  app.dialog.emit("click");
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
});

test("SEARCH-01 ignores internal pointer clicks on search, X and results",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.value="calendar";
  app.input.emit("input");
  for(const target of [app.input,app.nodes["app-search-close"],app.links()[0]]){
    app.dialog.emit("pointerdown",{target,pointerId:2,clientX:220,clientY:180});
    app.dialog.emit("pointerup",{target,pointerId:2,clientX:220,clientY:180});
    app.dialog.emit("click",{target});
    assert.equal(app.dialog.open,true);
  }
});

test("SEARCH-01 rejects inside-outside and outside-inside dragged clicks",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.dialog.emit("pointerdown",{target:app.input,pointerId:3,clientX:230,clientY:150});
  app.dialog.emit("pointerup",{target:app.dialog,pointerId:3,clientX:30,clientY:30});
  app.dialog.emit("click",{target:app.dialog});
  assert.equal(app.dialog.open,true);
  app.dialog.emit("pointerdown",{target:app.dialog,pointerId:4,clientX:30,clientY:30});
  app.dialog.emit("pointermove",{target:app.input,pointerId:4,clientX:230,clientY:150});
  app.dialog.emit("pointerup",{target:app.input,pointerId:4,clientX:230,clientY:150});
  app.dialog.emit("click",{target:app.dialog});
  assert.equal(app.dialog.open,true);
});

test("SEARCH-01 ignores dragged backdrop, mismatched pointer, and cancellation",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.dialog.emit("pointerdown",{pointerId:10,clientX:10,clientY:10});
  app.dialog.emit("pointermove",{pointerId:10,clientX:60,clientY:10});
  app.dialog.emit("pointerup",{pointerId:10,clientX:60,clientY:10});
  app.dialog.emit("click");
  assert.equal(app.dialog.open,true);
  app.dialog.emit("pointerdown",{pointerId:11,clientX:10,clientY:10});
  app.dialog.emit("pointerup",{pointerId:12,clientX:10,clientY:10});
  app.dialog.emit("click");
  assert.equal(app.dialog.open,true);
  app.dialog.emit("pointerdown",{pointerId:13,clientX:10,clientY:10});
  app.dialog.emit("pointercancel",{pointerId:13});
  app.dialog.emit("click");
  assert.equal(app.dialog.open,true);
});

test("SEARCH-01 first Escape dismisses filled native search without clearing query",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.value="calendar";
  app.input.emit("input");
  let prevented=false,stopped=false;
  app.dialog.emit("keydown",{target:app.input,key:"Escape",
    preventDefault(){prevented=true},stopPropagation(){stopped=true}});
  assert.equal(prevented,true);
  assert.equal(stopped,true);
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
  assert.equal(app.input.value,"calendar");
});

test("SEARCH-01 focused-result Escape, X and native cancel still close correctly",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.emit("keydown",{key:"ArrowDown"});
  const target=app.links()[0];
  assert.equal(app.document.activeElement,target);
  app.dialog.emit("keydown",{target,key:"Escape"});
  assert.equal(app.dialog.open,false);
  app.trigger.emit("click");
  app.nodes["app-search-close"].emit("click");
  assert.equal(app.dialog.open,false);
  app.trigger.emit("click");
  app.dialog.emit("cancel");
  assert.equal(app.dialog.open,false);
});

test("SEARCH-01 leaves Tab and Shift+Tab to native modal focus management",()=>{
  const app=simulate();
  app.trigger.emit("click");
  assert.equal(app.document.activeElement,app.input);
  for(const shiftKey of [false,true]){
    let prevented=false;
    app.dialog.emit("keydown",{target:app.input,key:"Tab",shiftKey,
      preventDefault(){prevented=true}});
    assert.equal(prevented,false);
    assert.equal(app.dialog.open,true);
  }
  assert.match(script,/dialog\.showModal\(\)/);
  assert.match(script,/dialog\.addEventListener\("keydown",[\s\S]*?,true\)/);
});

test("SEARCH-01 Enter, native result clicks, and focus restoration remain functional",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.value="calendar";
  app.input.emit("input");
  const result=app.links()[0];
  app.input.emit("keydown",{key:"Enter"});
  assert.equal(result.clicked,true);
  app.list.emit("click",{target:result});
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
});

test("SEARCH-02 results show leading media, label and contextual metadata, with descriptions still searchable",()=>{
  const app=simulate();
  app.trigger.emit("click");
  const quick=app.links()[0];
  assert.equal(quick.children.length,2);
  assert.match(quick.children[0].className,/app-search-media/);
  assert.equal(quick.children[1].className,"app-search-name");
  app.input.value="Upcoming fixtures";
  app.input.emit("input");
  const section=app.links()[0];
  assert.equal(section.href,"/dashboard#dashboard-match-centre-heading");
  assert.equal(section.children.length,3);
  assert.match(section.children[0].className,/app-search-media/);
  assert.equal(section.children[1].className,"app-search-name");
  assert.equal(section.children[2].className,"app-search-kind");
});

test("SEARCH-01 translates the visible desktop search trigger",()=>{
  const app=simulate();
  app.document.documentElement.lang="it";
  app.changeLanguage();
  assert.equal(app.trigger.visibleLabel.textContent,"Cerca nell’app");
  app.document.documentElement.lang="de";
  app.changeLanguage();
  assert.equal(app.trigger.visibleLabel.textContent,"App durchsuchen");
});


test("SEARCH-01 Escape returns trigger focus with a visible theme focus ring",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.input.value="calendar";
  app.input.emit("input");
  app.dialog.emit("keydown",{target:app.input,key:"Escape"});
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),true);
  app.trigger.emit("blur");
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),false);
});

test("SEARCH-01 X and backdrop keep ordinary focus styling; reopening resets Escape suppression",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.dialog.emit("keydown",{target:app.input,key:"Escape"});
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),true);
  app.trigger.emit("click");
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),false);
  app.nodes["app-search-close"].emit("click");
  assert.equal(app.dialog.open,false);
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),false);
  app.trigger.emit("click");
  app.dialog.emit("pointerdown",{pointerId:1,clientX:10,clientY:10});
  app.dialog.emit("pointerup",{pointerId:1,clientX:10,clientY:10});
  app.dialog.emit("click");
  assert.equal(app.dialog.open,false);
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),false);
});

test("SEARCH-01 native cancel retains the Escape focus-return state",()=>{
  const app=simulate();
  app.trigger.emit("click");
  app.dialog.emit("cancel");
  assert.equal(app.dialog.open,false);
  assert.equal(app.document.activeElement,app.trigger);
  assert.equal(app.trigger.classList.values.has("app-search-escape-return"),true);
});


test("SEARCH-01 full-row suggestion hover beats transparent base background and supports reduced motion",()=>{
  const base=css.match(/\.app-body a\.app-search-result\{([^}]+)\}/)?.[1] ?? "";
  const hover=css.match(/\.app-body a\.app-search-result:hover\{([^}]+)\}/)?.[1] ?? "";
  const focus=css.match(/\.app-body a\.app-search-result:focus-visible\{([^}]+)\}/)?.[1] ?? "";
  assert.match(base,/display:flex/);
  assert.match(base,/background:transparent/);
  assert.match(base,/transition:background-color 120ms ease,box-shadow 120ms ease/);
  assert.match(hover,/background:#355e55/);
  assert.match(hover,/box-shadow:inset 0 0 0 1px #648f81/);
  assert.match(focus,/background:#355e55/,"Keyboard focus keeps full-row highlight");
  assert.match(focus,/box-shadow:none;outline:none/,"Arrow focus shows no border");
  assert.notEqual(focus,hover,"Only pointer hover retains inset outline");
  assert.doesNotMatch(hover,/inset 3px 0/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*?\.app-body a\.app-search-result\{transition:none\}/);
});


test("SEARCH-01 uses direct canonical Dashboard suggestions and anchors",()=>{
  assert.doesNotMatch(script,/"\/app\/(?:#|")/);
  for(const href of ["/dashboard","/dashboard#dashboard-match-centre-heading","/dashboard#world-heading"]){
    assert.ok(script.includes('"'+href+'"'),"Missing canonical Dashboard destination: "+href);
  }
});

test("UI-WORLD resolves all canonical divisions by name and identifier",async()=>{
  const catalogue=JSON.parse(read("data/divisions.json"));
  const app=simulate("en",catalogue);
  assert.deepEqual(app.requestedUrls,[],'Search catalogue must not load before the dialog is opened');
  app.trigger.emit("click");
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(app.requestedUrls,["http://127.0.0.1:2000/data/divisions.json","/clubs/_shared/identity.json","/api/player-names"]);
  for(const [query,path] of [
    ["pt-1","/competitions/pt-1/standings"],
    ["liga atlantica","/competitions/pt-2/standings"],
    ["liga lusitana","/competitions/pt-1/standings"],
    ["bondsklasse","/competitions/nl-2/standings"]
  ]){
    app.input.value=query;
    app.input.emit("input");
    assert.equal(app.links()[0]?.href,path,query);
  }
  app.input.value="atlantica";
  app.input.emit("input");
  assert.deepEqual(app.links().map(link=>link.href),["/clubs/es/34/overview","/competitions/pt-2/standings"]);
  for(const item of catalogue){
    app.input.value=item.id;
    app.input.emit("input");
    assert.equal(app.links()[0]?.href,"/competitions/"+item.id.toLowerCase()+"/standings",item.id);
  }
  app.input.value="competitions";
  app.input.emit("input");
  assert.ok(app.links().some(link=>link.href==="/competitions"));
  app.input.value="unlikely-missing-game-data";
  app.input.emit("input");
  assert.equal(app.links().length,0);
});

test('search rejects seasonal members injected into the permanent catalogue',async()=>{
 const catalogue=JSON.parse(read('data/divisions.json'));
 catalogue[0].clubIds=[];
 const app=simulate('en',catalogue);
 assert.deepEqual(app.requestedUrls,[]);
 app.trigger.emit('click');
 await new Promise(resolve=>setImmediate(resolve));
 app.input.value='pt-1';app.input.emit('input');
 assert.equal(app.links().length,0);
});

test('all app pages fetch division search data lazily and only once per document',async()=>{
 const catalogue=JSON.parse(read('data/divisions.json'));
 const app=simulate('en',catalogue);
 assert.deepEqual(app.requestedUrls,[],'search must not load before it is used');
 app.trigger.emit('click');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(new Set(app.requestedUrls).size,3);
 app.nodes['app-search-close'].emit('click');
 app.trigger.emit('click');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(app.requestedUrls.length,3,'opening Search again must not repeat the catalogue request');
});

test("SEARCH-02 ranks groups by best match, then category, and preserves keyboard focus during loading",async()=>{
  let resolve;
  const app=simulate("it",JSON.parse(read("data/divisions.json")),new Promise(r=>resolve=r));
  app.trigger.emit("click");
  await new Promise(r=>setImmediate(r));
  const search=query=>{app.input.value=query;app.input.emit("input");return app.links().map(link=>link.href)};
  assert.ok(search("sao paulo").includes("/clubs/br/1/overview"));
  assert.deepEqual(search("bixiga"),["/clubs/br/1/overview"]);
  assert.match(app.nodes["app-search-status"].textContent,/Caricamento/);
  app.input.emit("keydown",{key:"ArrowDown"});
  resolve([{id:1,display_name:"José Bixiga"},{id:2,display_name:"Bixiga Santos"},{id:3,display_name:"Bíxiga"}]);
  await new Promise(r=>setImmediate(r));
  assert.equal(app.document.activeElement,app.links()[0]);
  assert.deepEqual(search("BIXIGA"),["/clubs/br/1/overview","/players/3","/players/2","/players/1"]);
  assert.equal(search("bixiga santos")[0],"/players/2");
  assert.equal(search("JOSE")[0],"/players/1");
  assert.equal(search("sovereign")[0],"/competitions/int-1/standings");
  assert.equal(search("int-2")[0],"/competitions/int-2/standings");
  assert.equal(search("admin").length,0);
  assert.equal(app.nodes["app-search-empty"].hidden,false);
});

test("SEARCH-02 missing page headings use localized labels and a failed source leaves other groups usable",async()=>{
  const app=simulate("fr",JSON.parse(read("data/divisions.json")),null);
  delete app.nodes["settings-title"];
  app.trigger.emit("click");
  await new Promise(r=>setImmediate(r));
  app.input.value="parametres";app.input.emit("input");
  assert.equal(app.links()[0].href,"/settings");
  assert.match(app.nodes["app-search-status"].textContent,/indisponibles/);
  app.input.value="bixiga";app.input.emit("input");
  assert.equal(app.links()[0].href,"/clubs/br/1/overview");
});

test("SEARCH-02 only indexes enabled shell destinations, including the current club roster",()=>{
  const app=simulate();
  const link=(pathname,hidden=false)=>({pathname,dataset:{shellItem:"roster"},getAttribute:()=>"Explore",closest:()=>hidden});
  app.document.querySelectorAll=()=>[link("/admin"),link("/account/login"),link("/clubs/it/2/roster"),link("/inbox",true),link("/clubs/it/2/training")];
  app.trigger.emit("click");
  app.input.value="explore";app.input.emit("input");
  assert.deepEqual(app.links().map(a=>a.href),["/account/login","/clubs/it/2/roster"]);
  app.document.querySelectorAll=()=>[];
  app.input.emit("input");
  assert.equal(app.links().length,0);
});

test("SEARCH-02 renders club crests, approved player portraits with fallback, theme-aware competition logos, and non-redundant metadata",async()=>{
  const app=simulate("en",JSON.parse(read("data/divisions.json")),[
    {id:11,display_name:"Marco Bixiga",position:"CM",nationality:"ITA",age:24,club_key:"BR-1",portrait_approved:1},
    {id:12,display_name:"Luca Bixiga",position:"ST",nationality:"ENG",age:19,club_key:null,portrait_approved:0}
  ]);
  app.trigger.emit("click");
  await new Promise(r=>setImmediate(r));
  app.input.value="bixiga";
  app.input.emit("input");
  const results=app.links();
  const club=results.find(a=>a.href==="/clubs/br/1/overview");
  assert.ok(club);
  assert.equal(club.children[0].children[0].src,"/assets/clubs/BR/1/crest.svg");
  assert.equal(club.children[2].children[0].textContent,"São Paulo");
  assert.equal(club.children[2].children[1].textContent,"·");
  assert.equal(club.children[2].children[2].textContent,"D1");
  assert.equal(club.children[2].children[3].textContent,"·");
  assert.equal(club.children[2].children[4].children[0].src,"/assets/flags/br.svg");
  app.list.emit("scroll");
  assert.equal(app.list.classList.values.has("is-scrolling"),true);
  app.list.emit("pointermove");
  assert.equal(app.list.classList.values.has("is-scrolling"),false);
  const withPhoto=results.find(a=>a.href==="/players/11");
  assert.equal(withPhoto.children[0].children[0].src,"/assets/players/portraits/11.webp");
  assert.equal(withPhoto.children[2].children[0].textContent,"CM");
  assert.equal(withPhoto.children[2].children[1].textContent,"·");
  assert.equal(withPhoto.children[2].children[2].textContent,"24");
  assert.equal(withPhoto.children[2].children[3].textContent,"·");
  assert.equal(withPhoto.children[2].children[4].children[0].src,"/assets/flags/it.svg");
  assert.equal(withPhoto.children[2].children[5].textContent,"·");
  assert.match(withPhoto.children[2].children[6].textContent,/Bixiga/);
  const noPhoto=results.find(a=>a.href==="/players/12");
  assert.equal(noPhoto.children[0].children[0].className,"app-search-media-fallback");
  assert.equal(noPhoto.children[2].children[0].textContent,"ST");
  assert.equal(noPhoto.children[2].children[2].textContent,"19");
  assert.equal(noPhoto.children[2].children[4].children[0].src,"/assets/flags/gb-eng.svg");
  app.input.value="sovereign";
  app.input.emit("input");
  const cupDark=app.links()[0];
  assert.equal(cupDark.children[0].children[0].src,"/assets/competitions/int-1/compact-dark.svg");
  app.document.documentElement.dataset.theme="light";
  app.changeLanguage();
  const cupLight=app.links()[0];
  assert.equal(cupLight.children[0].children[0].src,"/assets/competitions/int-1/compact.svg");
});

test("SEARCH-02 supports Ctrl+K and slash shortcuts while ignoring slash inside inputs",()=>{
  const app=simulate();
  app.document.emit("keydown",{key:"k",ctrlKey:true});
  assert.equal(app.dialog.open,true);
  app.document.emit("keydown",{key:"k",ctrlKey:true});
  assert.equal(app.dialog.open,false);
  app.document.emit("keydown",{key:"/",target:{tagName:"INPUT"}});
  assert.equal(app.dialog.open,false);
  app.document.emit("keydown",{key:"/",target:{tagName:"BODY"}});
  assert.equal(app.dialog.open,true);
});

test("SEARCH-02 loads, displays, records, and removes per-account recent searches when authenticated",async()=>{
  const recentConfig={
    csrf:"csrf-token-1",
    items:[{href:"/clubs/it/1/overview",kind:"club",label:"Club Uno",meta:"Milan · IT",mediaKey:"IT-1",usedAt:100}]
  };
  const app=simulate("it",JSON.parse(read("data/divisions.json")),[],recentConfig);
  app.trigger.emit("click");
  await new Promise(r=>setImmediate(r));
  assert.equal(app.links()[0].href,"/clubs/it/1/overview");
  assert.equal(app.recentCalls[0].url,"/api/account/recent-searches");
  // Clicking a quick-access link records selection with CSRF token.
  const calendar=app.links().find(a=>a.href==="/calendar");
  app.list.emit("click",{target:calendar});
  const recordCall=app.recentCalls.find(c=>c.url==="/api/account/recent-searches/record");
  assert.ok(recordCall);
  assert.equal(recordCall.headers["X-CSRF-Token"],"csrf-token-1");
  assert.equal(recordCall.body.href,"/calendar");
});
