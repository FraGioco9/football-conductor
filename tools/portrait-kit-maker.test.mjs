import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { patterns } from './portrait-kit-garment.mjs';
import { PATTERNS, SLEEVES, SLOTS, createState, labelRows, languages, palette, patchChoices, toRender, translate } from './portrait-kit-maker/model.mjs';
import { buildPage } from './portrait-kit-maker/build.mjs';

const club = { countryId: 'IT', clubId: 1, primaryName: 'Example', primaryColor: '#a52332', secondaryColor: '#d5aa46' };

test('the editor offers exactly the patterns of the renderer', () => assert.deepEqual([...PATTERNS].sort(), Object.keys(patterns).sort()));
test('every label exists in the five languages', () => {
  for (const [key, row] of Object.entries(labelRows)) { assert.equal(row.length, languages.length, key); assert.ok(row.every(v => v.trim()), key); }
  for (const key of [...PATTERNS, ...SLOTS, ...SLEEVES]) assert.ok(labelRows[key], key);
  const source = readFileSync(new URL('./portrait-kit-maker/editor.mjs', import.meta.url), 'utf8');
  for (const [, key] of source.matchAll(/\bt\('(\w+)'\)/g)) assert.ok(labelRows[key], key);
  assert.equal(translate('en', 'home'), 'Home');
});
test('kits are independent and can be reset', () => {
  const state = createState(club);
  assert.equal(state.kit('home').primary, '#A52332'); assert.equal(state.kit('away').primary, '#D5AA46'); assert.equal(state.kit('third'), null);
  state.change('home', 'primary', '#FFFFFF');
  assert.equal(state.kit('home').sleeves, '#FFFFFF'); assert.equal(state.kit('away').primary, '#D5AA46');
  state.createThird(); state.change('third', 'pattern', 'sash');
  assert.equal(state.kit('third').width, 35); assert.equal(state.kit('home').pattern, 'solid');
  state.removeThird(); assert.equal(state.kit('third'), null);
  state.reset('home'); assert.equal(state.kit('home').primary, '#A52332');
  state.change('home', 'primary', '#D5AA46'); assert.ok(state.similar('home'));
  assert.throws(() => state.change('home', 'constructor', 1), /Invalid field/);
});
test('editor fields become renderer options', () => {
  const kit = createState(club).kit('home');
  assert.deepEqual([toRender(kit).sleeves, toRender(kit).hem, toRender(kit).shortsSide], ['#A52332', kit.edges, null]);
  assert.equal(toRender({ ...kit, pattern: 'vertical' }).sleeves, 'pattern');
  for (const pattern of PATTERNS.filter(p => p !== 'solid')) {
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'solid' }).sleeves, '#A52332', pattern);
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'follow' }).sleeves, ['sash', 'central', 'chevron'].includes(pattern) ? '#A52332' : 'pattern', pattern);
  }
  // Cuffs and collar share one colour; the sleeves have their own.
  const { sleeves, collar, cuffs } = toRender({ ...kit, sleeves: '#000000', edges: '#FFFFFF' });
  assert.deepEqual([sleeves, collar, cuffs], ['#000000', '#FFFFFF', '#FFFFFF']);
  assert.equal(toRender({ ...kit, hem: true, edges: '#000000' }).hem, '#000000');
  assert.equal(toRender({ ...kit, hem: false }).hem, null);
  assert.ok(palette(club).includes('#FFFFFF'));
});
test('the page is one self-contained file', () => {
  const page = buildPage({ 'IT-1': 'data:image/webp;base64,AA' }, { 'IT-1': 'data:image/webp;base64,BB' });
  assert.doesNotMatch(page, /\/\*(STYLES|DATA|ENGINE|EDITOR)\*\//);
  assert.doesNotMatch(page, /^(import|export) /m);
  assert.doesNotMatch(page, /<(script|img|link)[^>]+(src|href)="https?:/);
  const { clubs, crests, competitions, photos } = JSON.parse(page.match(/<script id="kit-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(clubs.length, 320); assert.equal(photos.length, 5); assert.ok(crests['IT-1']);
  assert.equal(new Set(clubs.map(c => c.countryId + '-' + c.clubId)).size, 320);
  // Every club starts with its approved league; clubs without one start without a patch.
  assert.equal(competitions.length, 18); assert.ok(competitions.every(c => c.name)); assert.equal(competitions.find(c => c.id === 'IT-1').src, 'data:image/webp;base64,BB');
  const league = id => clubs.find(c => c.countryId + '-' + c.clubId === id).league;
  assert.deepEqual(['IT-1', 'IT-16', 'IT-17', 'IT-33'].map(league), ['IT-1', 'IT-1', 'IT-2', null]);
  for (const c of clubs) assert.ok(patchChoices(c, competitions).includes(c.league));
  assert.deepEqual(patchChoices(clubs.find(c => c.countryId === 'IT'), competitions), ['IT-1', 'IT-2', 'int-1', 'int-2', null]);
});
