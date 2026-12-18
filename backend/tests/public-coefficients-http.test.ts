import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/errors.ts';
import { handlePublicCoefficients } from '../src/http-public-coefficients.ts';

const row = (id: string) => ({
  id, rank: 1, points: { numerator: '1', denominator: '2' }, seasonPoints: [],
});
const clubs = [row('IT-1'), row('BR-40')];
const countries = [row('IT')];
const snapshot = { mode: 'official' as const, season: 2, day: 56, seasons: [2, 1] };
const result = { ...snapshot, clubs, countries, world: { private: true } };

function call(query: string, read: Parameters<typeof handlePublicCoefficients>[2], method = 'GET') {
  const url = new URL('https://example.test/api/competitions/coefficients?' + query);
  return handlePublicCoefficients(new Request(url, { method }), url.searchParams, read);
}

async function check(response: Response, status: number, body: unknown) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('allow'), null);
  assert.deepEqual(await response.json(), body);
}

test('coefficients preserve snapshot mode, row selection and public fields', async () => {
  for (const [query, expected] of [
    ['', { rows: clubs }],
    ['scope=clubs&club=IT-1', { rows: [clubs[0]] }],
    ['club=BR-40', { rows: [clubs[1]] }],
    ['club=NL-39', { rows: [] }],
    ['mode=official&scope=countries', { rows: countries }],
    ['mode=live&scope=all', { clubs, countries }],
  ] as const) {
    const calls: string[] = [];
    await check(await call(query, async mode => { calls.push(mode); return result; }),
      200, { data: { ...snapshot, ...expected } });
    assert.deepEqual(calls, [query.includes('mode=official') ? 'official' : 'live']);
  }
  await check(await call('scope=all', async () => null), 200, { data: null });
});

test('coefficients reject methods and malformed queries before reading', async () => {
  let reads = 0;
  const read = async () => { reads++; return null; };
  await check(await call('unknown=1', read, 'POST'), 405, { error: { code: 'method_not_allowed' } });
  for (const query of [
    'mode=', 'mode=LIVE', 'scope=', 'scope=club', 'season=1', 'mode=live&mode=live',
    'scope=clubs&scope=all', 'club=IT-1&club=IT-1', 'club=', 'club=IT-0', 'club=IT-01',
    'club=IT-41', 'club=XX-1', 'scope=countries&club=IT-1', 'scope=all&club=IT-1',
  ]) {
    await check(await call(query, read), 422, { error: { code: 'invalid_public_request' } });
  }
  assert.equal(reads, 0);
});

test('coefficients distinguish stale world and hide other reader errors', async () => {
  await check(await call('', async () => { throw new ApiError(409, 'stale_world'); }),
    409, { error: { code: 'stale_world' } });
  for (const error of [new Error('private'), new ApiError(503, 'admin_unavailable')]) {
    await check(await call('', async () => { throw error; }),
      503, { error: { code: 'sporting_data_unavailable' } });
  }
});
