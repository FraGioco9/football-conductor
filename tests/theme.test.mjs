import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const source = read("assets/theme.js");
const shells = ["dashboard/index.html","calendar/index.html",
  "settings/index.html","competitions/index.html",
  "competitions/_shared/index.html"];
const countries = ["br","de","eng","es","fr","it","nl","pt"];
const routes = countries.flatMap(country=>[1,2].map(tier=>
  "competitions/"+country+"-"+tier+"/index.html"));

function boot(value,blocked=false,{canonical,writeBlocked=false,returnEntries=[],referrer='',crypto}={}) {
  const attrs={};
  const buttons=["dark","light"].map(themeChoice=>({
    dataset:{themeChoice},attrs:{},handlers:{},
    setAttribute(name,value){this.attrs[name]=value;},
    addEventListener(name,fn){this.handlers[name]=fn;}
  }));
  const img={
    src:"../../assets/brand/symbol-dark.svg",
    getAttribute(name){return name==="src"?this.src:null;},
    setAttribute(name,value){if(name==="src")this.src=value;}
  };
  const meta={setAttribute(name,value){attrs[name]=value;}};
  const events={};
  const storage=new Map(value===undefined?[]:[["football-conductor:theme",value]]);
  if(canonical!==undefined)storage.set("football-conductor:theme",canonical);
  const returns=new Map(returnEntries);
  const sessionStorage={getItem:key=>returns.get(key)??null,setItem:(key,value)=>returns.set(key,value),removeItem:key=>returns.delete(key)};
  const location=new URL("https://app.example.test/calendar?season=2");
  const window={
    crypto,
    fcRoutesRegistry:{parseRoute:path=>["/calendar","/dashboard"].includes(path)},
    localStorage:{
      getItem:key=>{if(blocked)throw Error("Storage blocked");return storage.get(key)??null;},
      setItem:(key,value)=>{if(blocked||writeBlocked)throw Error("Storage blocked");storage.set(key,value);},
      removeItem:key=>{if(blocked)throw Error("Storage blocked");storage.delete(key);}
    },
    addEventListener:(type,callback)=>events[type]=callback
  };
  const document={
    readyState:"loading",referrer,
    documentElement:{setAttribute:(key,value)=>attrs[key]=value},
    querySelector:()=>meta,
    querySelectorAll:selector=>selector==="[data-theme-choice]"?buttons:
      selector===".brand-image, .app-brand-symbol"?[img]:[],
    addEventListener:(type,callback)=>events[type]=callback
  };
  runInNewContext(source,{window,document,sessionStorage,location,URL},{timeout:1000});
  return {attrs,buttons,img,events,storage,window,returns};
}

test("theme defaults to dark, with invalid or inaccessible saved values",()=>{
  for(const value of [undefined,"auto","LIGHT",""]) {
    const s=boot(value);
    assert.equal(s.attrs["data-theme"],"dark");
    assert.equal(s.attrs.content,"#101A1D");
    s.events.DOMContentLoaded();
    assert.equal(s.buttons[0].attrs["aria-pressed"],"true");
    assert.equal(s.buttons[1].attrs["aria-pressed"],"false");
  }
  const blocked=boot("light",true);
  assert.equal(blocked.attrs["data-theme"],"dark");
  blocked.events.DOMContentLoaded();
  assert.doesNotThrow(()=>blocked.buttons[1].handlers.click());
  assert.equal(blocked.attrs["data-theme"],"light");
  assert.doesNotMatch(source,/prefers-color-scheme|matchMedia/);
});

test("saved Light applies before document-ready, persists, and follows other tabs",()=>{
  const s=boot("light");
  assert.equal(s.attrs["data-theme"],"light");
  assert.equal(s.attrs.content,"#F4F7F4");
  s.events.DOMContentLoaded();
  assert.equal(s.img.src,"../../assets/brand/symbol-light.svg");
  assert.equal(s.buttons[1].attrs["aria-pressed"],"true");
  s.buttons[0].handlers.click();
  assert.equal(s.storage.get("football-conductor:theme"),"dark");
  assert.equal(s.img.src,"../../assets/brand/symbol-dark.svg");
  s.storage.set("football-conductor:theme","light");
  s.events.storage({key:"football-conductor:theme",newValue:"light"});
  assert.equal(s.attrs["data-theme"],"light");
  assert.equal(s.storage.get("football-conductor:theme"),"light");
  assert.equal(s.buttons[1].attrs["aria-pressed"],"true");
  assert.equal(typeof s.window.fcThemeRebind,"function");
  assert.doesNotThrow(()=>s.window.fcThemeRebind());
});

test("all published static pages bootstrap theme ahead of their first stylesheet",()=>{
  const pages=["index.html","guide/index.html",...shells,...routes];
  assert.equal(pages.length,23);
  for(const path of pages) {
    const html=read(path),script=html.indexOf("assets/theme.js");
    assert.ok(script>=0,path);
    assert.ok(script<html.indexOf("assets/landing.css"),path);
    assert.equal((html.match(/assets\/theme\.js/g)||[]).length,1,path);
  }
  const generator=read("tools/generate-app-pages.mjs");
  assert.match(read("templates/app-page.html"),/assets\/theme\.js/);
});

test("Settings theme control is accessible and localized in all five languages",()=>{
  for(const path of shells) {
    const markup=read(path);
    assert.match(markup,/role="group" aria-labelledby="app-theme-heading"/);
    for(const value of ["dark","light"])
      assert.match(markup,new RegExp('data-theme-choice="'+value+'" aria-pressed="(?:true|false)"'));
  }
  const js=read("assets/app.js");
  for(const key of ["themeHeading","themeHelp","themeDark","themeLight"])
    assert.equal((js.match(new RegExp(key+":","g"))||[]).length,5,key);
  assert.match(read("assets/landing.css"),/:root\[data-theme="light"\]/);
  assert.match(read("assets/app.css"),/html\[data-theme="light"\] \.app-search-panel/);
  assert.match(read("assets/app.css"),/\.app-theme-choice:focus-visible/);
});

test("late competition hydration explicitly rebinds stored-theme brand and controls",()=>{
  assert.ok(read("assets/competition-page.js").includes("window.fcThemeRebind?.()"));
  const state=boot("light");
  state.events.DOMContentLoaded();
  state.window.fcThemeRebind();
  assert.equal(state.img.src,"../../assets/brand/symbol-light.svg");
  assert.equal(state.buttons[1].attrs["aria-pressed"],"true");
});


test("legacy theme events cannot restore a retired preference",()=>{
 const s=boot(undefined,false);
 s.storage.set("football-architect:theme","light");
 s.events.storage({key:"football-architect:theme",newValue:"light"});
 assert.equal(s.attrs["data-theme"],"dark");
 assert.equal(s.storage.has("football-conductor:theme"),false);
});
test("only canonical login return is validated and consumed",()=>{
  const old="football-architect:login-return",key="football-conductor:login-return";
  const s=boot(undefined,false,{returnEntries:[[old,"/calendar?season=2#day"]]});
  assert.equal(s.window.fcLoginReturn.peek(),"/dashboard");
  assert.equal(s.returns.has(key),false);
  assert.equal(s.returns.has(old),true);
  assert.equal(s.window.fcLoginReturn.take(),"/account");
  assert.equal(s.returns.size,1);
  for(const raw of ["//evil.test","https://evil.test","/unknown","/%2f%2fevil.test"]){
    const bad=boot(undefined,false,{returnEntries:[[key,raw]]});
    assert.equal(bad.window.fcLoginReturn.peek(),"/dashboard");
    assert.equal(bad.window.fcLoginReturn.take(),"/account");
    assert.equal(bad.returns.size,0);
  }
  const both=boot(undefined,false,{returnEntries:[[key,"/dashboard"],[old,"/calendar"]]});
  assert.equal(both.window.fcLoginReturn.take(),"/dashboard");
  assert.equal(both.returns.size,1);
  both.window.fcLoginReturn.remember();assert.equal(both.returns.get(key),"/calendar?season=2");
  both.returns.set(old,"/dashboard");both.window.fcLoginReturn.clear();assert.equal(both.returns.size,1);
});

test("theme storage events re-read the canonical value",()=>{
 const key="football-conductor:theme";
 const s=boot(undefined,false,{canonical:"dark"});
 s.storage.set(key,"light");
 s.events.storage({key,newValue:"dark"});
 assert.equal(s.attrs["data-theme"],"light");
 s.storage.clear();s.events.storage({key:null});
 assert.equal(s.attrs["data-theme"],"dark");
 const blocked=boot(undefined,true);blocked.events.DOMContentLoaded();blocked.buttons[1].handlers.click();
 assert.equal(blocked.attrs["data-theme"],"light");
});

test("plain-HTTP LAN pages get a secure randomUUID; native implementations are kept",()=>{
  const lan={getRandomValues:bytes=>globalThis.crypto.getRandomValues(bytes)};
  boot(undefined,false,{crypto:lan});
  const ids=Array.from({length:50},()=>lan.randomUUID());
  for(const id of ids)assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set(ids).size,ids.length);
  const native=()=>"native",secure={getRandomValues:lan.getRandomValues,randomUUID:native};
  boot(undefined,false,{crypto:secure});
  assert.equal(secure.randomUUID,native);
});

test("every page that creates request IDs loads theme.js first",()=>{
  const pages=["admin/contracts/index.html","admin/calendar/index.html","admin/index.html","admin/reset/index.html","clubs/_training/index.html","dashboard/index.html"];
  for(const page of pages){
    const first=read(page).match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/);
    assert.match(first[1],/\/assets\/theme\.js$/,page);
    assert.doesNotMatch(first[0],/\b(?:defer|async)\b/,page);
  }
});
