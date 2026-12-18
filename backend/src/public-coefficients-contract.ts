import type { readSportingCoefficients } from './coefficient-read.ts';

type Query = {
  mode: 'live' | 'official';
  scope: 'clubs' | 'countries' | 'all';
  club: string | null;
};

type Result = NonNullable<Awaited<ReturnType<typeof readSportingCoefficients>>>;
export type CoefficientSnapshot = Omit<Result, 'world'>;

const clubId = /^(IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;

export function parsePublicCoefficientsQuery(params: URLSearchParams): Query | null {
  const mode = params.get('mode') ?? 'live';
  const scope = params.get('scope') ?? 'clubs';
  const club = params.get('club');

  if (mode !== 'live' && mode !== 'official') return null;
  if (scope !== 'clubs' && scope !== 'countries' && scope !== 'all') return null;
  for (const key of params.keys()) {
    if (!['mode', 'scope', 'club'].includes(key) || params.getAll(key).length !== 1) return null;
  }
  if (club !== null && (scope !== 'clubs' || !clubId.test(club))) return null;
  return { mode, scope, club };
}

export function projectPublicCoefficients(result: CoefficientSnapshot | null, query: Query) {
  if (!result) return { data: null };
  // The reader can resolve a live request to an official snapshot.
  const { mode, season, day, seasons, clubs, countries } = result;
  const snapshot = { mode, season, day, seasons };
  if (query.scope === 'all') return { data: { ...snapshot, clubs, countries } };
  const rows = query.scope === 'countries' ? countries : clubs;
  return { data: { ...snapshot, rows: query.club === null ? rows : rows.filter(row => row.id === query.club) } };
}
