import test from 'node:test';
import assert from 'node:assert/strict';
import {cohortStrata,assignReferenceObservations,retainedFitsSlot} from './maturation-cohort.mjs';

const slot=(id,age=20)=>({id,age,role:'ST',tier:2});
const observation=(id,target,aptitude,age=20)=>({...slot(id,age),target,aptitude,
 nationality:'IT',secondaryNationality:null,referenceOnly:true});

test('empirical samples are permuted within age, role and tier without replacement',async()=>{
 const samples=[observation('a',70,92),observation('b',74,36),observation('c',79,81,21)];
 const slots=[slot('x'),slot('y'),slot('z',21)];
 const assigned=await assignReferenceObservations(slots,cohortStrata(samples),async (rows,key,purpose)=>
  purpose==='observations'?[...rows].reverse():rows);
 assert.equal(assigned.get('x').observation,samples[1]);
 assert.equal(assigned.get('y').observation,samples[0]);
 assert.equal(assigned.get('z').observation,samples[2]);
});

test('retained primary and secondary nationality and empirical quality condition the slot',async()=>{
 const samples=[observation('a',70,92),observation('b',74,36)];
 const current=slot('x');
 const assigned=await assignReferenceObservations([current,slot('y')],cohortStrata(samples),async rows=>rows);
 const reference=assigned.get('x');
 const player={age:20,primaryRole:'ST',originTier:null,nationality:'IT',secondaryNationality:null};
 assert.equal(retainedFitsSlot(player,current,reference,73),true);
 assert.equal(retainedFitsSlot({...player,secondaryNationality:'DE'},current,reference,73),false);
 assert.equal(retainedFitsSlot({...player,originTier:3},current,reference,73),false);
 assert.equal(retainedFitsSlot(player,current,reference,75),false);
 assert.equal(player.originTier,null);
});
