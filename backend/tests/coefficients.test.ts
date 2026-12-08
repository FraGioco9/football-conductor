import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import type { Fixture } from '../src/initial-schedule.ts';
import {domesticUnits,internationalUnits,countryUnits,weightedUnits,compareUnits,compareRanked} from '../src/domain/qualification/coefficients.ts';
const f=(n:number)=>({numerator:BigInt(n),denominator:1n});
describe('COEF arithmetic',()=>{
 it('uses exact domestic endpoints and equal boundary',()=>{
  assert.deepEqual([domesticUnits(1,1),domesticUnits(1,16),domesticUnits(2,1),domesticUnits(2,16)],[3000,1500,1500,0]);
  assert.equal(domesticUnits(1,2),2900);
  assert.throws(()=>domesticUnits(1,17));
 });
 it('applies cumulative bonuses, direct compensation and competition scale',()=>{
  assert.equal(internationalUnits('int-1',0,0,2,true),180);
  assert.equal(internationalUnits('int-1',2,0,2,false),180);
  assert.equal(internationalUnits('int-2',2,0,2,false),90);
  assert.equal(internationalUnits('int-1',13,0,5,false),1260);
 });
 it('averages all participants exactly',()=>{
  assert.deepEqual(countryUnits([30,15,0]),{numerator:45n,denominator:3n});
  assert.throws(()=>countryUnits([]));
 });
 it('normalizes short windows and decays inactive seasons',()=>{
  assert.equal(compareUnits(weightedUnits([f(60),f(30)]),{numerator:510n,denominator:11n}),0);
  assert.equal(compareUnits(weightedUnits([f(0),f(2400),f(2400),f(2400),f(2400)]),f(1680)),0);
  assert.equal(compareUnits(weightedUnits([f(60)]),f(60)),0);
 });
 it('breaks exact ties by recent results then stable ID',()=>{
  assert.equal(compareRanked({id:'z',seasons:[f(5),f(0)]},{id:'a',seasons:[f(0),f(6)]}),-1);
  assert.equal(compareRanked({id:'a',seasons:[f(5)]},{id:'z',seasons:[f(5)]}),-1);
 });
});

describe('COEF seasonal evidence', () => {
 it('scores legs after extra time and keeps shootout advancement separate', async () => {
  const { deriveSeasonCoefficientEvidence } = await import('../src/coefficient-season-evidence.ts');
  const clubIds = Array.from({ length: 32 }, (_, i) => `IT-${i + 1}`);
  const cupIds = clubIds.slice(0, 24);
  const bindings = [
   { competitionId: 'IT-1', clubIds: clubIds.slice(0, 16) },
   { competitionId: 'IT-2', clubIds: clubIds.slice(16) },
   { competitionId: 'int-1', clubIds: cupIds },
  ];
  const fixtures: Fixture[] = bindings.flatMap(({ competitionId, clubIds }) =>
   clubIds.flatMap((homeClubId, i) => (
    competitionId === 'int-1'
     ? [1, 2, 3].map(offset => clubIds[(i + offset) % clubIds.length])
     : clubIds.filter(id => id !== homeClubId)
   ).map(awayClubId => ({
    id: `${competitionId}:${homeClubId}:${awayClubId}`, competitionId, day: 1, marker: 'test', round: 1, homeClubId, awayClubId,
   }))),
  );
  const results = new Map<string, { homeGoals: number; awayGoals: number; winnerClubId?: string }>(
   fixtures.map(fixture => [fixture.id, { homeGoals: 0, awayGoals: 0 }]),
  );
  const cupTable = await (await import('../src/league-standings.ts')).rankLeagueTable(
   'int-1', cupIds, fixtures.filter(fixture => fixture.competitionId === 'int-1'), results, 'a seed for the table',
  );
  const homeClubId = cupTable[4].clubId;
  const awayClubId = cupTable[11].clubId;
  const firstLeg = { id: 'playoff-first', day: 2, homeClubId: awayClubId, awayClubId: homeClubId };
  const lastLeg = { id: 'playoff-last', day: 3, homeClubId, awayClubId };
  results.set(firstLeg.id, { homeGoals: 1, awayGoals: 0 });
  // The away club wins the shootout after losing the leg 1–0 in extra time.
  results.set(lastLeg.id, { homeGoals: 1, awayGoals: 0, winnerClubId: awayClubId });
  const replay = {
   progression: {
    snapshot: { bindings }, lastDay: 3, schedule: { season: 1, seed: 'a seed for the table', fixtures }, results,
    ties: new Map([['playoff', {
     competitionId: 'int-1', phaseId: 'playoffs', fixtures: [{ fixture: firstLeg }, { fixture: lastLeg }],
    }]]),
   },
  } as unknown as Parameters<typeof deriveSeasonCoefficientEvidence>[0];
  const evidence = await deriveSeasonCoefficientEvidence(replay);
  assert.equal(evidence.clubs.length, 32);
  assert.equal(evidence.clubs.find(club => club.clubId === homeClubId)?.internationalUnits, 9 * 30);
  assert.equal(evidence.clubs.find(club => club.clubId === awayClubId)?.internationalUnits, 10 * 30);
  assert.equal(evidence.clubs.find(club => club.clubId === cupTable[0].clubId)?.internationalUnits, 12 * 30);
  assert.equal(evidence.countries[0].units.denominator, 24n);
 });
});
