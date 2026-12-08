import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import type { Fixture } from '../src/initial-schedule.ts';
import {domesticUnits,internationalUnits,clubUnits,countryUnits,weightedUnits,compareUnits,compareRanked} from '../src/domain/qualification/coefficients.ts';
const f=(n:number)=>({numerator:BigInt(n),denominator:1n});
it('club components share a 100-point scale and keep the international weight at zero', () => {
 assert.equal(compareUnits(clubUnits(3000, 0), f(2000)), 0);
 assert.equal(compareUnits(clubUnits(0, 42 * 30), f(1000)), 0);
 assert.equal(compareUnits(clubUnits(3000, 42 * 30), f(3000)), 0);
 assert.equal(compareUnits(clubUnits(2400, 630), clubUnits(3000, 0)), -1);
});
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
  const progression = {
    snapshot: { bindings }, lastDay: 3, schedule: { season: 1, seed: 'a seed for the table', fixtures }, results,
    ties: new Map([['playoff', {
     competitionId: 'int-1', phaseId: 'playoffs', fixtures: [{ fixture: firstLeg }, { fixture: lastLeg }],
    }]]),
  } as unknown as Parameters<typeof deriveSeasonCoefficientEvidence>[0];
  const evidence = await deriveSeasonCoefficientEvidence(progression);
  assert.equal(evidence.clubs.length, 32);
  assert.equal(evidence.clubs.find(club => club.clubId === homeClubId)?.internationalUnits, 9 * 30);
  assert.equal(evidence.clubs.find(club => club.clubId === awayClubId)?.internationalUnits, 10 * 30);
  assert.equal(evidence.clubs.find(club => club.clubId === cupTable[0].clubId)?.internationalUnits, 12 * 30);
  assert.equal(evidence.countries[0].units.denominator, 24n);
 });
});

describe('COEF history', () => {
 it('retains the residual score through inactivity and rejects a gap in published seasons', async () => {
  const { readSportingCoefficients } = await import('../src/coefficient-read.ts');
  const { canonicalHash } = await import('../src/catalogue-snapshot.ts');
  const countries = ['BR', 'DE', 'ENG', 'ES', 'FR', 'IT', 'NL', 'PT'];
  const snapshot = async (season: number, day: number, inactive: boolean) => {
   const clubs = countries.flatMap(countryId => Array.from({ length: 32 }, (_, i) => ({
    countryId, clubId: `${countryId}-${countryId === 'IT' && i === 0 && inactive ? 33 : i + 1}`,
    domesticUnits: countryId === 'IT' && i === 0 && !inactive ? 3000 : 0, internationalUnits: 0,
   })));
   const facts = { season, throughDay: day, clubs, countries: countries.map(countryId => ({
    countryId, units: { numerator: '0', denominator: '6' },
   })) };
   return { season_number: season, day, facts_hash: await canonicalHash(facts),
    facts_json: JSON.stringify(facts), outcome_hash: 'a'.repeat(64), receipt_hash: 'a'.repeat(64),
    publication_hash: 'b'.repeat(64), archive_hash: 'b'.repeat(64) };
  };
  const world = { schema_version: 1, generation: '99c8ae1c-0656-4a64-9c7d-dec0a4b43fcf',
   revision: 90, season_number: 3, day: 20, phase: 'active' };
  const live = await snapshot(3, 20, false);
  const inactive = await snapshot(2, 56, true);
  const original = await snapshot(1, 56, false);
  let rows = [inactive, original];
  const db = { prepare(sql: string) {
   return {
    first: async () => sql.includes('world_state') ? world : null,
    bind: (...args: unknown[]) => ({
     first: async () => args[2] === 3 ? live : inactive,
     all: async () => ({ results: rows.filter(row => row.season_number <= Number(args[3])) }),
    }),
   };
  } } as unknown as Parameters<typeof readSportingCoefficients>[0];
  const liveRanking = await readSportingCoefficients(db, { mode: 'live' });
  assert.deepEqual(liveRanking?.seasons, [3, 2, 1]);
  const points = liveRanking?.clubs.find(club => club.id === 'IT-1')?.points;
  assert.ok(points);
  assert.equal(BigInt(points.numerator) * 9n, BigInt(points.denominator) * 400n);
  assert.deepEqual(liveRanking?.clubs.find(club => club.id === 'IT-1')?.seasonPoints, [
   { numerator: '252000', denominator: '3780' },
   { numerator: '0', denominator: '30' },
   { numerator: '252000', denominator: '3780' },
  ]);
  const official = await readSportingCoefficients(db, { mode: 'official' });
  assert.equal(official?.season, 2);
  assert.ok(!official?.clubs.some(club => club.id === 'IT-1'));
  rows = [original];
  await assert.rejects(readSportingCoefficients(db, { mode: 'live' }), /coefficient_evidence_invalid/);
 });
});
