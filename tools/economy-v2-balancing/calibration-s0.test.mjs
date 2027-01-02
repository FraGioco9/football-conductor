import test from 'node:test';
import assert from 'node:assert/strict';
import {openingAgeCounts} from './calibration-s0.mjs';
import {approvedReferenceProfile} from '../world-bootstrap-791/planner.mjs';

test('opening ages match the approved profile, scaled to the calibration population',()=>{
 const counts=openingAgeCounts(5888),profile=approvedReferenceProfile();
 assert.equal(counts.length,24);
 assert.equal(counts.reduce((a,b)=>a+b,0),5888);
 const planned=profile.ageCounts.reduce((t,x)=>t+x.count,0);
 profile.ageCounts.forEach((x,i)=>assert.ok(Math.abs(counts[i]-x.count*5888/planned)<=1,`age ${x.age}`));
});

test('opening ages are stationary: retirements equal entrants',()=>{
 const counts=openingAgeCounts(5888),{retirementHazards,expectedAnnualEntrants}=approvedReferenceProfile();
 const retiring=counts.reduce((t,n,i)=>t+n*retirementHazards[i],0);
 assert.ok(Math.abs(retiring-expectedAnnualEntrants*5888/6400)<2);
});
