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
