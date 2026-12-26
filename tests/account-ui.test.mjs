import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {accountTarget,resolveLanguage,readSavedLanguage}=require('../assets/account-ui.js');
test('account entry uses app host and carries only supported language and one-time tokens without a visible return destination',()=>{
 assert.equal(accountTarget('http://localhost:2000/account/login/?next=%2Fsettings%2F','it'),'http://app.localhost:2000/account/login?lang=it');
 assert.equal(accountTarget('https://www.example.com/account/register/?origin=https://evil.invalid','de'),'https://app.example.com/account/register?lang=de');
 assert.equal(accountTarget('https://app.example.com/account/login/?next=//evil.invalid','fr'),'https://app.example.com/account/login?lang=fr');
 assert.throws(()=>accountTarget('https://example.com/api/admin','it'));
 assert.equal(new URL(accountTarget('https://example.com/account/recover/?token='+'a'.repeat(64),'es')).searchParams.get('token'),'a'.repeat(64));
 assert.equal(new URL(accountTarget('http://app.localhost:2000/account/','xx')).searchParams.get('lang'),null);
 assert.equal(accountTarget('http://192.168.1.90:2000/account/login/?next=%2Fdashboard','it'),'http://192.168.1.90:2000/account/login?lang=it');
 assert.equal(accountTarget('http://10.0.0.15:2000/account/','en'),'http://10.0.0.15:2000/account');
});
test('language selection prioritizes explicit trusted handoff then saved language with English fallback',()=>{
 assert.equal(resolveLanguage('it','de'),'it');
 assert.equal(resolveLanguage('zz','de'),'de');
 assert.equal(resolveLanguage(null,'fr'),'fr');
 assert.equal(resolveLanguage(null,null),'en');
});

test('public pages and templates emit internal links without trailing slashes',async()=>{
 const {readdir,readFile}=await import('node:fs/promises');
 async function check(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   const file=new URL(entry.name+(entry.isDirectory()?'/':''),directory);
   if(entry.isDirectory()){await check(file);continue;}
   if(!entry.name.endsWith('.html'))continue;
   const html=await readFile(file,'utf8');
   for(const [,href] of html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/g)){
    if(!href.startsWith('/')||href.startsWith('//'))continue;
    const path=new URL(href,'https://fa.invalid').pathname;
    assert.ok(path==='/'||!path.endsWith('/'),file.pathname+': '+href);
   }
  }
 }
 for(const name of ['account','calendar','dashboard','settings','clubs','competitions','guide','templates'])await check(new URL('../'+name+'/',import.meta.url));
});

test('authentication pages have no back button or embedded language selector',async()=>{
 const {readFile}=await import('node:fs/promises');
 for(const route of ['login','register','recover','verify-email']){
  for(const file of ['../account/'+route+'/index.html','../templates/account-auth-'+route+'.html']){
   const html=await readFile(new URL(file,import.meta.url),'utf8');
   assert.doesNotMatch(html,/account-go-back|account-language|@@ACCOUNT_AUTH_LANGUAGE@@/,file);
  }
 }
 const shared=await readFile(new URL('../assets/account-ui.js',import.meta.url),'utf8');
 assert.doesNotMatch(shared,/account-go-back|configureBack|account-language-trigger/);
 const theme=await readFile(new URL('../assets/theme.js',import.meta.url),'utf8');
 assert.match(theme,/peek\(\)/);
});

test('registration and recovery send the selected interface locale, not the browser default, to the mock delivery API',async()=>{
 const {readFile}=await import('node:fs/promises');
 for(const file of ['account-onboarding.js','account-recovery.js']){
  const source=await readFile(new URL('../assets/'+file,import.meta.url),'utf8');
  assert.match(source,/'Accept-Language':ui\.language/,file);
 }
});

test('all authentication pages render the shared app shell without an embedded language control',async()=>{
 const {readFile}=await import('node:fs/promises');
 for(const route of ['login','register','recover','verify-email']){
  const html=await readFile(new URL('../account/'+route+'/index.html',import.meta.url),'utf8');
  assert.match(html,/<aside class="fc-shell-sidebar"/);
  assert.match(html,/<header class="fc-shell-topbar">/);
  assert.match(html,/<main class="app-main" id="main-content"/);
  assert.match(html,/<h1 class="app-page-title"/);
  assert.match(html,/<section class="app-panel app-authentication-card" inert/);
  assert.equal((html.match(/id="account-language-trigger"/g)||[]).length,0);
  assert.match(html,/<meta name="referrer" content="no-referrer">/);
  assert.match(html,/<meta name="robots" content="noindex,nofollow">/);
 }
});

test('#915 S0-39 auth availability feedback describes a temporary failure in every locale',async()=>{
 const {readFile}=await import('node:fs/promises');
 const cases=[
  {
    "file": "account-onboarding.js",
    "expected": [
      "Account registration is currently unavailable. Please try again later.",
      "La registrazione non è al momento disponibile. Riprova più tardi.",
      "Die Registrierung ist derzeit nicht verfügbar. Bitte später erneut versuchen.",
      "El registro no está disponible en este momento. Inténtalo más tarde.",
      "L’inscription est actuellement indisponible. Veuillez réessayer plus tard."
    ],
    "obsolete": [
      "Account registration is not available yet.",
      "La registrazione non è ancora disponibile.",
      "Die Registrierung ist noch nicht verfügbar.",
      "El registro todavía no está disponible.",
      "L’inscription n’est pas encore disponible."
    ]
  },
  {
    "file": "account-recovery.js",
    "expected": [
      "Password recovery is currently unavailable. Please try again later.",
      "Il recupero della password non è al momento disponibile. Riprova più tardi.",
      "Die Passwortwiederherstellung ist derzeit nicht verfügbar. Bitte später erneut versuchen.",
      "La recuperación de contraseña no está disponible en este momento. Inténtalo más tarde.",
      "La récupération du mot de passe est actuellement indisponible. Veuillez réessayer plus tard."
    ],
    "obsolete": [
      "This service is not yet available.",
      "Il servizio non è ancora disponibile.",
      "Der Dienst ist noch nicht verfügbar.",
      "El servicio todavía no está disponible.",
      "Le service n’est pas encore disponible."
    ]
  }
];
 for(const {file,expected,obsolete} of cases){
  const source=await readFile(new URL('../assets/'+file,import.meta.url),'utf8');
  for(const copy of expected)assert.ok(source.includes(copy),file+': '+copy);
  for(const copy of obsolete)assert.ok(!source.includes(copy),file+': obsolete copy');
 }
});


test('account language ignores legacy storage',()=>{
 const key='football-conductor:language',old='football-architect:language';
 const values=new Map([[old,'fr']]);
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 assert.equal(readSavedLanguage(storage),null);assert.equal(values.has(key),false);assert.equal(values.get(old),'fr');values.set(key,'fr');
 values.set(old,'it');assert.equal(readSavedLanguage(storage),'fr');
 values.set(key,'invalid');assert.equal(readSavedLanguage(storage),null);assert.equal(values.get(old),'it');
 values.delete(key);values.set(old,'de');assert.equal(readSavedLanguage({...storage,setItem(){throw Error('denied')}}),null);assert.equal(values.get(old),'de');
 assert.equal(readSavedLanguage({getItem(){throw Error('denied')}}),null);
});

test('Account browser global and its direct consumers use the canonical FC namespace',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {runInNewContext}=await import('node:vm');
 const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
 const source=await read('assets/account-ui.js');
 const listeners=[];
 const window={document:{readyState:'loading',documentElement:{dataset:{}},addEventListener:(name)=>listeners.push(name)},location:{href:'https://app.example.com/account/login?lang=it',replace(){assert.fail('unexpected redirect')}},localStorage:{getItem:()=>null},addEventListener:(name)=>listeners.push(name)};
 runInNewContext(source,{window,URL});
 assert.equal(window.fcAccountUI.language,'it');
 assert.equal(window.fcAccountUI.redirecting,false);
 assert.equal(window.document.documentElement.lang,'it');
 assert.equal(Object.hasOwn(window,'faAccountUI'),false);
 assert.deepEqual(listeners,['DOMContentLoaded','storage']);
 for(const path of ['account-login.js','account-onboarding.js','account-recovery.js','account-settings.js','account-verification.js','sidebar-first-paint.js','local-dev-inbox-link.js']){
  const consumer=await read('assets/'+path);
  assert.match(consumer,/window\.fcAccountUI\b/,path);
  assert.doesNotMatch(consumer,/\bfaAccountUI\b/,path);
 }
 for(const route of ['account','account/login','account/recover','account/register','account/verify-email']){
  const html=await read(route+'/index.html');
  assert.match(html,/window\.fcAccountUI\?\.language/,route);
  assert.doesNotMatch(html,/\bfaAccountUI\b/,route);
 }
});

test('A03 account API namespace is canonical across tracked request producers and routers',async()=>{
 const {execFileSync}=await import('node:child_process');
 const {API_ROUTE_INVENTORY}=await import('../backend/src/api-route-inventory.mjs');
 const {readFileSync}=await import('node:fs');
 const {fileURLToPath}=await import('node:url');
 const root=fileURLToPath(new URL('../',import.meta.url));
 const files=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(path=>/^(?:assets|backend\/src|backend\/tools|tools|templates|\.github\/workflows)\//.test(path)&&/\.(?:js|mjs|cjs|ts|mts|cts|html|yml|yaml|ps1)$/.test(path));
 assert.ok(files.includes('backend/src/index.ts')&&files.includes('assets/account-login.js'));
 const noQuery=API_ROUTE_INVENTORY.filter(r=>r.query==='none'&&!r.path.includes(':')).map(r=>r.path);
 assert.ok(noQuery.every(path=>/^\/api\/[A-Za-z0-9/-]+$/.test(path)));
 const querylessLiteral=new RegExp('(?:'+noQuery.join('|')+')\\?[A-Za-z][A-Za-z0-9_]*=');
 for(const path of files){
  const source=readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\\/','/');
  assert.doesNotMatch(source,/\/api\/player(?:\/|['"\x60])/,'retired account namespace: '+path);
  assert.doesNotMatch(source,/\/api\/account\/account\//,'duplicate account segment: '+path);
  // DEV query admission and the inventory use exact routes. Literal unexpected
  // selectors in application request producers are regressions, not aliases.
  if(/^(?:assets|templates|backend\/tools|tools|\.github\/workflows)\//.test(path))assert.doesNotMatch(source,querylessLiteral,'query on selector-free API: '+path);
  assert.doesNotMatch(source,/\/api\/admin\/seasons\/history(?:[/?'"\x60]|$)/,'retired Admin archive history API: '+path);
  assert.doesNotMatch(source,/\/api\/clubs\/[^\r\n]{0,180}\/seasons\/[^\r\n]{0,120}\/overview(?:[/?'"\x60]|$)/,'retired club season overview API: '+path);
  assert.doesNotMatch(source,/\/api\/(?:environment|local-dev\/inbox|admin\/dev-operator)(?:[/?'"\x60]|$)/,'retired DEV namespace: '+path);
 }
 const router=readFileSync(new URL('../backend/src/index.ts',import.meta.url),'utf8');
 assert.ok(router.includes("url.pathname.startsWith('/api/account/')"));
 assert.ok(router.includes("url.pathname==='/api/players'"),'footballer collection is unchanged');
});
