import divisions from '../../data/divisions.json' with {type:'json'};
import { loadSeasonSnapshotAuthority } from './season-snapshot-authority.ts';
import { canonicalHash } from './catalogue-snapshot.ts';
import type { SeasonCoefficientEvidence } from './coefficient-season-evidence.ts';
import type { Database } from './database.ts';
import {
  COEFFICIENT_VERSION, POINT_SCALE, compareRanked, weightedUnits, type Fraction,
} from './domain/qualification/coefficients.ts';
import { ApiError } from './errors.ts';
import { readWorld } from './world-repository.ts';

type ReadRequest = { mode: 'live' } | { mode: 'official'; season?: number };

interface SnapshotRow {
  season_number: number;
  day: number;
  facts_hash: string;
  facts_json: string;
  outcome_hash: string;
  receipt_hash: string | null;
  publication_hash: string | null;
  archive_hash: string | null;
}

type StoredFacts = Omit<SeasonCoefficientEvidence, 'countries'> & {
  countries: { countryId: string; units: { numerator: string; denominator: string } }[];
};

const snapshotSelect = `
  SELECT s.season_number, s.day, s.facts_hash, s.facts_json, s.outcome_hash,
    o.outcome_hash AS receipt_hash, p.archive_hash AS publication_hash, a.archive_hash
  FROM sporting_coefficient_snapshots s
  LEFT JOIN season_lineup_day_outcomes o
    ON o.generation=s.generation AND o.season_number=s.season_number AND o.day=s.day
  LEFT JOIN sporting_coefficient_publications p
    ON p.generation=s.generation AND p.season_number=s.season_number AND p.day=s.day AND p.rules_version=s.rules_version
  LEFT JOIN season_archives a
    ON a.generation=p.generation AND a.season_number=p.season_number
`;

function invalidEvidence(): never {
  throw new ApiError(503, 'coefficient_evidence_invalid');
}

const hash = /^[a-f0-9]{64}$/;
const decimal = /^(0|[1-9][0-9]{0,15})$/;
const clubScore = (value: number) => Number.isSafeInteger(value) && value >= 0;

async function decodeSnapshot(row: SnapshotRow, official: boolean): Promise<SeasonCoefficientEvidence> {
  try {
    if (!hash.test(row.outcome_hash) || row.outcome_hash !== row.receipt_hash
      || (official && (row.day !== 56 || !row.publication_hash
        || !hash.test(row.publication_hash) || row.publication_hash !== row.archive_hash))) return invalidEvidence();

    const facts = JSON.parse(row.facts_json) as StoredFacts;
    if (facts.season !== row.season_number || facts.throughDay !== row.day || facts.clubs.length !== 256
      || facts.countries.length !== 8 || await canonicalHash(facts) !== row.facts_hash) return invalidEvidence();

    const countryIds = new Set(facts.countries.map(country => country.countryId));
    if (countryIds.size !== 8 || new Set(facts.clubs.map(club => club.clubId)).size !== 256
      || facts.clubs.some(club => typeof club.clubId !== 'string' || !club.clubId.startsWith(club.countryId + '-')
        || !countryIds.has(club.countryId) || !clubScore(club.domesticUnits)
        || !clubScore(club.internationalUnits) || !clubScore(club.domesticUnits + club.internationalUnits))) {
      return invalidEvidence();
    }
    const countries = facts.countries.map(({ countryId, units }) => {
      if (typeof countryId !== 'string' || !countryId || typeof units.numerator !== 'string'
        || typeof units.denominator !== 'string' || !decimal.test(units.numerator)
        || !decimal.test(units.denominator) || units.denominator === '0') return invalidEvidence();
      return { countryId, units: { numerator: BigInt(units.numerator), denominator: BigInt(units.denominator) } };
    });
    return { ...facts, countries };
  } catch {
    return invalidEvidence();
  }
}

function rankSnapshots(first: SeasonCoefficientEvidence, window: SeasonCoefficientEvidence[]) {
  const clubSeasons = window.map(snapshot => new Map(snapshot.clubs.map(club => [club.clubId, {
    numerator: BigInt(club.domesticUnits + club.internationalUnits), denominator: 1n,
  }])));
  const countrySeasons = window.map(snapshot => new Map(snapshot.countries.map(country => [country.countryId, country.units])));
  const zero = { numerator: 0n, denominator: 1n };
  const exactPoints = (score: Fraction) => ({
    numerator: score.numerator.toString(),
    denominator: (score.denominator * BigInt(POINT_SCALE)).toString(),
  });
  const ranking = (entries: { id: string; seasons: Fraction[] }[]) => entries.sort(compareRanked).map((entry, index) => {
    const score = weightedUnits(entry.seasons);
    return {
      id: entry.id,
      rank: index + 1,
      points: exactPoints(score),
      seasonPoints: entry.seasons.map(exactPoints),
    };
  });

  return {
    clubs: ranking(first.clubs.map(({ clubId }) => ({
      id: clubId, seasons: clubSeasons.map(scores => scores.get(clubId) ?? zero),
    }))),
    countries: ranking(first.countries.map(({ countryId }) => ({
      id: countryId, seasons: countrySeasons.map(scores => scores.get(countryId) ?? invalidEvidence()),
    }))),
  };
}

/** Internal backend read. Each result is pinned to one generation and revision. */
export async function readSportingCoefficients(db: Database, request: ReadRequest) {
  const world = await readWorld(db);
  const latestOfficial = world.phase === 'closed' ? world.seasonNumber : world.seasonNumber - 1;
  const live = request.mode === 'live' && world.phase === 'active';
  const season = live ? world.seasonNumber
    : request.mode === 'official' ? request.season ?? latestOfficial : latestOfficial;

  if (request.mode === 'official' && request.season !== undefined
    && (!Number.isSafeInteger(request.season) || request.season < 1 || request.season > latestOfficial)) {
    throw new ApiError(422, 'coefficient_season_invalid');
  }
  if (season < 1) return null;

  const day = live ? world.day : 56;
  const first = await db.prepare(`${snapshotSelect}
    WHERE s.generation=? AND s.rules_version=? AND s.season_number=? AND s.day=?
    ${live ? '' : 'AND p.season_number IS NOT NULL'}
  `).bind(world.generation, COEFFICIENT_VERSION, season, day).first<SnapshotRow>();

  const preseason = live && day<=12;
  let anchor:SeasonCoefficientEvidence|null = first ? await decodeSnapshot(first,!live) : null;
  if(preseason){
    // Active administrative days precede calendar publication and may have no day snapshot.
    // The approved roster supplies identities only. No ranking is inferred from its order.
    if(!anchor){
      const {snapshot}=await loadSeasonSnapshotAuthority(db,world);
      const clubs=snapshot.bindings.flatMap(binding=>{
        const division=divisions.find(item=>item.id===binding.competitionId);
        return division ? binding.clubIds.map(clubId=>({clubId,countryId:division.countryId,
          domesticUnits:0,internationalUnits:0})) : [];
      });
      const countries=[...new Set(clubs.map(club=>club.countryId))].map(countryId=>({
        countryId,units:{numerator:0n,denominator:1n},
      }));
      anchor={season,throughDay:day,clubs,countries};
    }else{
      anchor={...anchor,clubs:anchor.clubs.map(club=>({...club,domesticUnits:0,internationalUnits:0})),
        countries:anchor.countries.map(country=>({...country,units:{numerator:0n,denominator:1n}}))};
    }
  }

  const historical = anchor ? (await db.prepare(`${snapshotSelect}
    WHERE s.generation=? AND s.rules_version=? AND s.season_number BETWEEN ? AND ?
      AND p.season_number IS NOT NULL
    ORDER BY s.season_number DESC
  `).bind(world.generation, COEFFICIENT_VERSION, Math.max(1, season - 4), season - 1).all<SnapshotRow>()).results : [];

  const current = await readWorld(db);
  if (current.generation !== world.generation || current.revision !== world.revision) {
    throw new ApiError(409, 'stale_world');
  }
  if (!anchor) return null;

  // A pre-publication prefix may be absent at rollout. A gap within published history is invalid.
  if (historical.some((row, index) => row.season_number !== season - index - 1)) return invalidEvidence();

  const window = [anchor, ...await Promise.all(historical.map(row => decodeSnapshot(row, true)))];
  return { world, mode: live ? 'live' as const : 'official' as const, season, day,
    seasons: window.map(snapshot => snapshot.season), ...rankSnapshots(anchor, window) };
}
