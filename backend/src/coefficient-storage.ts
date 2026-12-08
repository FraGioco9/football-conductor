import { canonicalHash } from './catalogue-snapshot.ts';
import type { SeasonCoefficientEvidence } from './coefficient-season-evidence.ts';
import type { Database, Statement } from './database.ts';
import { COEFFICIENT_VERSION } from './domain/qualification/coefficients.ts';
import type { LineupDailyEvidenceV2 } from './lineup-day-evidence-v2.mjs';
import type { WorldV1 } from './types.ts';

/** Append after the day receipt and world advance in the caller's atomic batch. */
export async function coefficientSnapshotWrite(
  db: Database,
  world: WorldV1,
  outcome: LineupDailyEvidenceV2,
  evidence: SeasonCoefficientEvidence,
): Promise<Statement> {
  const { payload } = outcome;
  if (world.phase !== 'active' || world.generation !== payload.generation
    || world.seasonNumber !== payload.season || world.day !== payload.day
    || evidence.season !== payload.season || evidence.throughDay !== payload.day) {
    throw new Error('Invalid coefficient snapshot boundary');
  }

  const facts = {
    ...evidence,
    countries: evidence.countries.map(({ countryId, units }) => ({
      countryId,
      units: { numerator: units.numerator.toString(), denominator: units.denominator.toString() },
    })),
  };
  return db.prepare(
    `INSERT INTO sporting_coefficient_snapshots
      (generation, season_number, day, rules_version, world_revision, outcome_hash, facts_hash, facts_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(world.generation, world.seasonNumber, world.day, COEFFICIENT_VERSION, world.revision,
    outcome.hash, await canonicalHash(facts), JSON.stringify(facts));
}

/** Append after the world is marked closed in the caller's atomic batch. */
export function coefficientPublicationWrite(db: Database, world: WorldV1, archiveHash: string): Statement {
  if (world.phase !== 'closed' || world.day !== 56) throw new Error('Invalid coefficient publication boundary');

  return db.prepare(
    `INSERT INTO sporting_coefficient_publications
      (generation, season_number, day, rules_version, world_revision, archive_hash)
      VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(world.generation, world.seasonNumber, world.day, COEFFICIENT_VERSION, world.revision, archiveHash);
}
