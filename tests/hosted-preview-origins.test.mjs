import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ui=require('../assets/account-ui.js');
const origin='https://preview.example.workers.dev';
test('workers.dev account routes preserve their exact HTTPS host instead of inventing app.*',()=>{
 for(const path of ['/account/login','/account/register/','/account/recover','/account/verify-email'])assert.equal(new URL(ui.accountTarget(origin+path,'it')).origin,origin);
 assert.equal(new URL(ui.accountTarget('https://example.com/account/login','en')).hostname,'app.example.com');
 assert.equal(new URL(ui.accountTarget('https://preview.workers.dev.evil.invalid/account/login','en')).hostname,'app.preview.workers.dev.evil.invalid');
});
test('workers.dev app and landing CTA stay on the same origin',()=>{
 const source=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');const code=source.slice(source.indexOf('  function appHref('),source.indexOf('  window.fcAppHref'));
 const context={window:{location:{hostname:new URL(origin).hostname,protocol:'https:'}},document:{documentElement:{dataset:{}}}};runInNewContext(code,context);assert.equal(context.appHref('/account/login'),'/account/login');
 const landing=readFileSync(new URL('../assets/landing.js',import.meta.url),'utf8'),link={href:'/dashboard'};runInNewContext(landing.slice(landing.indexOf('  const previewHost ='),landing.indexOf('  // The preview is')),{document:{documentElement:{dataset:{}},querySelectorAll:()=>[link]},window:{location:{hostname:new URL(origin).hostname,protocol:'https:'}}});assert.equal(link.href,'/dashboard');
});

test('approved custom Preview stays same-origin; production and lookalikes do not',()=>{
 const custom='https://app.preview.footballconductor.com',host=new URL(custom).hostname,token='a'.repeat(64);
 for(const path of ['/account/login','/account/register','/account/recover?token='+token,'/account/verify-email?token='+token]){
  const target=new URL(ui.accountTarget(custom+path,'it'));
  assert.equal(target.origin,custom);
  assert.equal(target.searchParams.get('lang'),'it');
  if(path.includes('token='))assert.equal(target.searchParams.get('token'),token);
 }
 for(const domain of ['footballconductor.com','preview.footballconductor.com','preview.footballconductor.com.evil.invalid']){
  assert.equal(new URL(ui.accountTarget('https://'+domain+'/account/login','en')).hostname,'app.'+domain);
 }
 const source=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('  function appHref('),source.indexOf('  window.fcAppHref'));
 const landing=readFileSync(new URL('../assets/landing.js',import.meta.url),'utf8');
 const cta=landing.slice(landing.indexOf('  const previewHost ='),landing.indexOf('  // The preview is'));
 for(const [hostname,app,site] of [[host,'','https://preview.footballconductor.com'],['preview.footballconductor.com',custom,''],['footballconductor.com','https://app.footballconductor.com',''],['app.footballconductor.com','','https://footballconductor.com'],['preview.footballconductor.com.evil.invalid','https://app.preview.footballconductor.com.evil.invalid','']]){
  const context={window:{location:{hostname,protocol:'https:'}},document:{documentElement:{dataset:{}}}};
  runInNewContext(code,context);
  assert.equal(context.appHref('/players/44?view=stats#x'),app+'/players/44?view=stats#x');
  assert.equal(context.siteHref('/guide'),site+'/guide');
  const link={href:'/dashboard'};
  runInNewContext(cta,{window:context.window,document:{documentElement:{dataset:{}},querySelectorAll:()=>[link]}});
  assert.equal(link.href,app+'/dashboard');
 }
});
