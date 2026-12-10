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
