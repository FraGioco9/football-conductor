import { abortUnless } from './command-guards.ts';
import { canonicalHash } from './catalogue-snapshot.ts';
import type { SeasonCoefficientEvidence } from './coefficient-season-evidence.ts';
import type { Database, Statement } from './database.ts';
import { COEFFICIENT_VERSION } from './domain/qualification/coefficients.ts';
import type { LineupDailyEvidenceV2 } from './lineup-day-evidence-v2.mjs';
import type { WorldV1 } from './types.ts';

async function snapshotValues(
  world: WorldV1,
  outcome: LineupDailyEvidenceV2,
  evidence: SeasonCoefficientEvidence,
) {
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
  return [world.generation, world.seasonNumber, world.day, COEFFICIENT_VERSION, world.revision,
    outcome.hash, await canonicalHash(facts), JSON.stringify(facts)] as const;
}

const insertSnapshot = `INSERT INTO sporting_coefficient_snapshots
  (generation, season_number, day, rules_version, world_revision, outcome_hash, facts_hash, facts_json)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

/** Append after the day receipt and world advance in the caller's atomic batch. */
export async function coefficientSnapshotWrite(
  db: Database, world: WorldV1, outcome: LineupDailyEvidenceV2, evidence: SeasonCoefficientEvidence,
): Promise<Statement> {
  return db.prepare(insertSnapshot).bind(...await snapshotValues(world, outcome, evidence));
}

/** Accept an identical snapshot or seed day 56 for a season already in flight at rollout. */
export async function ensureFinalCoefficientSnapshot(
  db: Database, world: WorldV1, outcome: LineupDailyEvidenceV2, evidence: SeasonCoefficientEvidence,
): Promise<Statement[]> {
  if (world.day !== 56) throw new Error('Invalid final coefficient snapshot');
  const values = await snapshotValues(world, outcome, evidence);
  const [generation, season, day, version, , outcomeHash, factsHash, factsJson] = values;
  return [
    db.prepare(`${insertSnapshot} ON CONFLICT(generation, season_number, day, rules_version) DO NOTHING`).bind(...values),
    abortUnless(db, `SELECT 1 FROM sporting_coefficient_snapshots
      WHERE generation=? AND season_number=? AND day=? AND rules_version=?
        AND outcome_hash=? AND facts_hash=? AND facts_json=?`,
    [generation, season, day, version, outcomeHash, factsHash, factsJson]),
  ];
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
