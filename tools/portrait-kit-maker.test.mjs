import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { patterns } from '../kit-editor/kit-garment.mjs';
import { PATTERNS, SLEEVES, SLOTS, countLabel, createState, defaultKits, labelRows, languages, palette, patchChoices, toRender, translate, validateKits } from '../kit-editor/kit-model.mjs';
import { kitArtwork } from '../kit-editor/shell.mjs';

const club = { countryId: 'IT', clubId: 1, primaryName: 'Example', primaryColor: '#a52332', secondaryColor: '#d5aa46' };

test('the editor offers exactly the patterns of the renderer', () => assert.deepEqual([...PATTERNS].sort(), Object.keys(patterns).sort()));
test('every label exists in the five languages', () => {
  for (const [key, row] of Object.entries(labelRows)) { assert.equal(row.length, languages.length, key); assert.ok(row.every(v => v.trim()), key); }
  for (const key of [...PATTERNS, ...SLOTS, ...SLEEVES]) assert.ok(labelRows[key], key);
  const source = readFileSync(new URL('../kit-editor/editor.mjs', import.meta.url), 'utf8');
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
  // Every pattern starts from its own suggested number and width, and the result can always be saved.
  for (const [pattern, count, width] of [['checks', 7, 50], ['graded', 9, 50], ['twin', 5, 45], ['vertical', 5, 50]]) {
    state.change('third', 'pattern', pattern); assert.deepEqual([state.kit('third').stripes, state.kit('third').width], [count, width], pattern);
  }
  for (const pattern of PATTERNS) { state.change('third', 'pattern', pattern); assert.ok(validateKits(club, state.kits()), pattern); assert.ok(labelRows[countLabel(pattern)], pattern); }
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
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'follow' }).sleeves, ['sash', 'central', 'chevron', 'cross', 'saltire', 'sides', 'twin', 'zigzag', 'waves', 'graded'].includes(pattern) ? '#A52332' : 'pattern', pattern);
  }
  // Cuffs and collar share one colour; the sleeves have their own.
  const { sleeves, collar, cuffs } = toRender({ ...kit, sleeves: '#000000', edges: '#FFFFFF' });
  assert.deepEqual([sleeves, collar, cuffs], ['#000000', '#FFFFFF', '#FFFFFF']);
  assert.equal(toRender({ ...kit, hem: true, edges: '#000000' }).hem, '#000000');
  assert.equal(toRender({ ...kit, hem: false }).hem, null);
  assert.ok(palette(club).includes('#FFFFFF'));
});
test('the page data holds every competition, the available crests and the approved leagues', () => {
  const { competitions, crests } = kitArtwork();
  assert.equal(competitions.length, 18); assert.ok(competitions.every(c => c.id && c.name));
  assert.equal(crests.length, 128); assert.ok(crests.includes('IT-1'));
  assert.deepEqual(patchChoices(club, competitions), ['IT-1', 'IT-2', 'int-1', 'int-2', null]);
});
test('only complete kits in official colours are accepted, and a save clears the unsaved mark', () => {
  const kits = defaultKits(club), change = fields => ({ ...kits, home: { ...kits.home, ...fields } });
  assert.ok(validateKits(club, kits));
  for (const fields of [{ primary: '#123456' }, { pattern: 'dots' }, { stripes: 999 }, { stripes: 4 }, { width: '1' }, { width: 4 }, { width: 96 }, { width: 50.5 }, { primaryOpacity: 4 }, { edgesOpacity: 101 }, { sleevesOpacity: null }, { extra: 1 }]) assert.ok(!validateKits(club, change(fields)), JSON.stringify(fields));
  for (const fields of [{ width: 5 }, { width: 95 }, { width: 37 }, { primaryOpacity: 5 }, { sideColorOpacity: 100 }]) assert.ok(validateKits(club, change(fields)), JSON.stringify(fields));
  assert.ok(!validateKits(club, { home: kits.home })); assert.ok(!validateKits(club, null));
  const state = createState(club); assert.equal(state.dirty(), false);
  state.createThird(); assert.equal(state.dirty(), true);
  state.markSaved(state.kits()); assert.equal(state.dirty(), false);
  assert.ok(createState(club, state.kits()).kits().third);
});
test('kits saved before opacity existed stay valid, with solid colours', () => {
  const old = Object.fromEntries(Object.entries(defaultKits(club)).map(([slot, kit]) => [slot, kit && Object.fromEntries(Object.entries(kit).filter(([k]) => !k.endsWith('Opacity')))]));
  assert.ok(!('primaryOpacity' in old.home));
  assert.deepEqual(validateKits(club, old), defaultKits(club));
  const state = createState(club, old); assert.equal(state.dirty(), false);
  state.change('home', 'edgesOpacity', 40); assert.equal(toRender(state.kit('home')).opacity.edges, 40); assert.equal(state.dirty(), true);
});
test('sleeves alike the shirt follow its opacity, and stop once they differ', () => {
  const state = createState(club), sleeves = () => state.kit('home').sleevesOpacity;
  state.change('home', 'primaryOpacity', 60); assert.equal(sleeves(), 60);
  state.change('home', 'sleevesOpacity', 80); state.change('home', 'primaryOpacity', 30); assert.equal(sleeves(), 80);
});
