import test from 'node:test';
import assert from 'node:assert/strict';
import {selectFormationClub,backfillFormationClubs,isFormationClubId} from '../backend/src/player-formation-club.mjs';
test('explicit, primary, secondary and worldwide formation selection',()=>{
 const first=()=>0,last=()=>0.999999;
 assert.equal(selectFormationClub({primaryNationality:'ITA',selectedClubId:'BR-40'},()=>{throw Error('no draw')}),'BR-40');
 assert.equal(selectFormationClub({primaryNationality:'ITA',secondaryNationality:'BRA'},first),'IT-1');
 assert.equal(selectFormationClub({primaryNationality:'ITA'},last),'IT-40');
 assert.equal(selectFormationClub({primaryNationality:'ARG',secondaryNationality:'BRA'},last),'BR-40');
 const all=new Set(Array.from({length:320},(_,i)=>selectFormationClub({primaryNationality:'ARG'},()=> (i+0.5)/320)));
 assert.equal(all.size,320);assert.ok([...all].every(isFormationClubId));
 assert.throws(()=>selectFormationClub({primaryNationality:'ITA',selectedClubId:'IT-41'},first));
});
test('one-time mixed backfill preserves all other fields and already assigned clubs',()=>{
 const before=Array.from({length:6},(_,i)=>({id:i+1,nationality:'ITA',clubKey:i<4?'BR-1':null,attributes:{speed:i+1},...(i===5?{formationClubId:'ENG-40'}:{})}));
 const {players,counts}=backfillFormationClubs(before,()=>0.9);
 assert.deepEqual(counts,{preserved:1,currentClub:2,random:3,withoutCurrentClub:1});
 assert.equal(players.filter(p=>p.formationClubId==='BR-1').length,2);
 assert.equal(players[5].formationClubId,'ENG-40');
 const strip=({formationClubId,...rest})=>rest;
 assert.deepEqual(players.map(strip),before.map(strip));
 assert.deepEqual(backfillFormationClubs(players,()=>{throw Error('no redraw')}).players,players);
});

test('offline CLI performs real one-time JSON file transformation at 6,400-player scale',async()=>{
 const {mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'fc-formation-'));
 try{
  const input=join(dir,'before.json'),output=join(dir,'after.json'),again=join(dir,'again.json');
  const before=Array.from({length:6400},(_,i)=>({id:i+1,nationality:'ITA',secondary_nationality:null,clubKey:'BR-1',age:16+i%24,attributes:{speed:i%95+1},nested:{name:'Example '+i,values:[0,null,false]}}));
  const raw=JSON.stringify(before);
  writeFileSync(input,raw);
  const script='tools/backfill-player-formation-clubs.mjs';
  const report=JSON.parse(execFileSync(process.execPath,[script,input,output],{encoding:'utf8'}));
  const after=JSON.parse(readFileSync(output,'utf8'));
  assert.deepEqual(report,{total:6400,preserved:0,currentClub:3200,random:3200,withoutCurrentClub:0,unrelatedFieldsUnchanged:true});
  assert.equal(after.filter(p=>p.formationClubId==='BR-1').length,3200);
  assert.equal(after.filter(p=>/^IT-/.test(p.formationClubId)).length,3200);
  assert.deepEqual(after.map(({formationClubId,...p})=>p),before);
  assert.equal(readFileSync(input,'utf8'),raw);
  const replay=JSON.parse(execFileSync(process.execPath,[script,output,again],{encoding:'utf8'}));
  assert.equal(replay.preserved,6400);
  assert.deepEqual(JSON.parse(readFileSync(again,'utf8')),after);
  assert.throws(()=>execFileSync(process.execPath,[script,input,output],{stdio:'pipe'}));
  assert.equal(readFileSync(input,'utf8'),raw);
  console.log('GEN04_OFFLINE_BACKFILL '+JSON.stringify(report));
 }finally{rmSync(dir,{recursive:true,force:true});}
});


test('GEN-04 Player Info renders the exact formation identity, published crest and safe link independently of employment',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {publicClubIdentityCatalog}=await import('../assets/match-public-context.mjs');
 const catalog=publicClubIdentityCatalog();
 const ui=readFileSync(new URL('../assets/player-detail.js',import.meta.url),'utf8');
 const start=ui.indexOf(' function verifiedClubCrest('),end=ui.indexOf(' function renderClub(){',start);
 assert.ok(start>=0&&end>start,'formation render source markers');
 const setContent=ui.match(/^ function setContent\(node,value\)\{[^\n]*\}$/m)?.[0];
 assert.ok(setContent,'real setContent helper');
 const node=(tag)=>({tag,children:[],dataset:{},append(...parts){this.children.push(...parts)},replaceChildren(...parts){this.children=parts;}});
 const rows=[];
 const panel={querySelector(selector){
  if(selector==='[data-detail-value="preferred_foot"]')return {closest(){return {after(row){rows.push(row)}}}};
  const label=selector==='[data-detail-label="formationClubId"]',value=selector==='[data-detail-value="formationClubId"]';
  if(label||value)return rows[0]?.children[label?0:1]??null;
  throw Error('Unexpected selector '+selector);
 }};
 const context={document:{createElement:node,createTextNode:text=>({tag:'text',textContent:text})},panel,player:{formationClubId:'BR-1',clubKey:'IT-1'},clubCatalog:catalog,language:()=> 'en'};
 const render=runInNewContext(ui.slice(start,end)+'\n'+setContent+'\nrenderYouthClub',context);
 const clubName=key=>catalog.clubs.find(c=>c.countryId+'-'+c.clubId===key).primaryName;
 render();
 assert.equal(rows.length,1);
 assert.equal(rows[0].children[0].textContent,'Youth Club');
 let link=rows[0].children[1].children[0];
 assert.equal(link.href,'/clubs/br/1/overview');
 assert.equal(link.children[0].src,'/assets/clubs/BR/1/crest.svg');
 assert.equal(link.children[1].textContent,clubName('BR-1'));
 context.player.clubKey='PT-1';render();
 assert.equal(rows.length,1);
 assert.equal(rows[0].children[1].children[0].href,'/clubs/br/1/overview');
 context.player={formationClubId:'BR-40',clubKey:null};render();
 link=rows[0].children[1].children[0];
 assert.equal(link.href,'/clubs/br/40/overview');
 assert.equal(link.children.length,1);
 assert.equal(link.children[0].textContent,clubName('BR-40'));
 context.player={formationClubId:'https://invalid.example'};render();
 assert.equal(rows[0].children[1].children[0].textContent,'—');
 context.player=null;render();
 assert.equal(rows[0].children[1].children[0].textContent,'—');
 assert.equal(rows.length,1);
});
