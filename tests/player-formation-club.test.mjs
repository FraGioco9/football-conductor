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
 const node=(tag)=>({
  tag,children:[],dataset:{},className:'',events:{},attributes:{},
  append(...parts){for(const part of parts){part.parent=this;this.children.push(part)}},
  replaceChildren(...parts){this.children=[];this.append(...parts)},
  querySelector(selector){return this.children.find(child=>'.'+child.className===selector)??null},
  setAttribute(name,value){this.attributes[name]=value},
  addEventListener(name,fn){this.events[name]=fn},
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this)},
  classList:{add(name){this.owner.className+=' '+name},owner:null}
 });
 const makeNode=tag=>{const el=node(tag);el.classList.owner=el;return el;};
 // Both generated shells must reserve the same row before any JS or profile load.
 for(const path of ['players/_shared/index.html','admin/players/preview/player/index.html']){
  const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.equal((html.match(/data-detail-value="formationClubId"/g)||[]).length,1);
  assert.match(html,/<dt data-detail-label="formationClubId">Youth Club<\/dt><dd data-detail-value="formationClubId"><span class="app-skeleton-bar" aria-hidden="true"><\/span><\/dd>/);
 }
 const row=makeNode('div'),label=makeNode('dt'),value=makeNode('dd'),skeleton=makeNode('span');
 skeleton.className='app-skeleton-bar';value.append(skeleton);row.append(label,value);
 const rows=[row];
 const panel={querySelector(selector){
  if(selector==='[data-detail-label="formationClubId"]')return label;
  if(selector==='[data-detail-value="formationClubId"]')return value;
  throw Error('Unexpected selector '+selector);
 }};
 const context={document:{createElement:makeNode,createTextNode:text=>({tag:'text',textContent:text})},panel,player:null,state:'loading',clubCatalog:null,clubCatalogResolved:false,language:()=> 'en'};
 const render=runInNewContext(ui.slice(start,end)+'\n'+setContent+'\nrenderYouthClub',context);
 const clubName=key=>catalog.clubs.find(c=>c.countryId+'-'+c.clubId===key).primaryName;
 render();
 assert.equal(rows.length,1);assert.equal(label.textContent,'Youth Club');assert.equal(value.children[0],skeleton,'keep first-paint skeleton');
 context.state='ready';context.player={formationClubId:'BR-1',clubKey:'IT-1'};render();
 assert.equal(value.children[0],skeleton,'keep skeleton during catalog request');
 context.clubCatalog=catalog;context.clubCatalogResolved=true;render();
 let link=value.children[0];
 assert.equal(link.href,'/clubs/br/1/overview');
 const crest=link.children[0],image=crest.children[0];
 assert.equal(crest.className,'app-player-contract-crest');
 assert.equal(crest.attributes['aria-hidden'],'true');
 assert.equal(image.src,'/assets/clubs/BR/1/crest.svg');
 assert.equal(image.width,24);assert.equal(image.height,24);
 assert.equal(link.children[1].textContent,clubName('BR-1'));
 image.events.error();assert.equal(crest.children.length,0);
 assert.match(crest.className,/app-world-club-crest-placeholder/);
 context.player.clubKey='PT-1';render();
 assert.equal(rows.length,1);
 assert.equal(value.children[0].href,'/clubs/br/1/overview');
 context.player={formationClubId:'BR-40',clubKey:null};render();
 link=value.children[0];
 assert.equal(link.href,'/clubs/br/40/overview');
 assert.equal(link.children.length,2);
 assert.match(link.children[0].className,/app-world-club-crest-placeholder/);
 assert.equal(link.children[0].children.length,0);
 assert.equal(link.children[1].textContent,clubName('BR-40'));
 context.player={formationClubId:'https://invalid.example'};render();
 assert.equal(value.children[0].textContent,'—');
 context.player=null;render();
 assert.equal(value.children[0].textContent,'—');
 assert.equal(rows.length,1);
});
