import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { manufacturerLogo } from '../assets/kit-images.mjs';
import { patterns } from '../assets/kit-garment.mjs';
import { SPONSOR_CATALOG, sponsorById, sponsorLogo } from '../assets/sponsor-catalog.mjs';
import { MANUFACTURERS, PATTERNS, SHORTS_PATTERNS, SIDE_STYLES, SLEEVES, SLOTS, countLabel, createState, defaultKits, hasMirror, hasShortsMirror, hasReviewKits, reviewKits, defaultManufacturer, keeperColors, labelRows, languages, neutrals, palette, patchChoices, storedKits, toRender, translate, validateKits } from '../kit-editor/kit-model.mjs';
import { kitArtwork } from '../kit-editor/shell.mjs';

test('kits saved before sponsor backgrounds remain readable without changing their appearance', () => {
  const club = { countryId: 'BR', clubId: 1, primaryColor: '#9B2E35', secondaryColor: '#181818' };
  const original = defaultKits(club);
  const old = Object.fromEntries(Object.entries(original).map(([slot, kit]) => {
    if (!kit) return [slot, null];
    const { sponsorPatch, sponsorPatchColor, tertiary, quaternary, tertiaryOpacity, quaternaryOpacity, ...previous } = kit;
    return [slot, previous];
  }));
  const before = JSON.stringify(old), restored = storedKits(club, old);
  assert.ok(restored);
  for (const slot of ['home', 'away', 'goalkeeper']) {
    assert.equal(restored[slot].sponsorPatch, false);
    assert.equal(toRender(restored[slot]).sponsorPatch, null);
    assert.equal(restored[slot].sponsor, original[slot].sponsor);
  }
  assert.equal(JSON.stringify(old), before);
});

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
  assert.equal(state.kit('third').width, 50); assert.equal(state.kit('home').pattern, 'solid');
  // Every pattern starts from its own suggested number and width, and the result can always be saved.
  for (const [pattern, count, width] of [['outlined', 9, 50], ['checks', 7, 50], ['graded', 9, 50], ['twin', 5, 45], ['vertical', 5, 50]]) {
    state.change('third', 'pattern', pattern); assert.deepEqual([state.kit('third').stripes, state.kit('third').width], [count, width], pattern);
  }
  for (const pattern of PATTERNS) { state.change('third', 'pattern', pattern); assert.ok(validateKits(club, state.kits()), pattern); assert.ok(labelRows[countLabel(pattern)], pattern); }
  state.removeThird(); assert.equal(state.kit('third'), null);
  state.reset('home'); assert.equal(state.kit('home').primary, '#A52332');
  state.change('home', 'primary', '#D5AA46'); assert.deepEqual(state.similar('home'), ['away']);
  assert.throws(() => state.change('home', 'constructor', 1), /Invalid field/);
});
test('editor fields become renderer options', () => {
  const kit = createState(club).kit('home');
  assert.deepEqual([toRender(kit).sleeves, toRender(kit).hem, toRender(kit).shortsSide], ['#A52332', kit.edges, null]);
  assert.equal(toRender({ ...kit, pattern: 'vertical' }).sleeves, 'pattern');
  for (const pattern of PATTERNS.filter(p => p !== 'solid')) {
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'solid' }).sleeves, '#A52332', pattern);
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'follow' }).sleeves, ['sash', 'sash2', 'sashLines', 'fanSash', 'central', 'chevron', 'chevron3', 'cross', 'cross2', 'sides', 'twin', 'graded', 'horizontal', 'band', 'doubleBand', 'halftone', 'hive', 'fishnet', 'waves', 'floral', 'bear', 'staircase', 'redeemer', 'sail', 'railway', 'sunburst', 'collarRays', 'chestChevron', 'crestBand', 'crestChecks'].includes(pattern) ? '#A52332' : 'pattern', pattern);
  }
  // One switch and one colour for every edge of the shirt; the sleeves have their own.
  const edged = hem => { const { sleeves, collar, cuffs, hem: bottom } = toRender({ ...kit, sleeves: '#000000', edges: '#FFFFFF', hem }); return [sleeves, collar, cuffs, bottom]; };
  assert.deepEqual(edged(true), ['#000000', '#FFFFFF', '#FFFFFF', '#FFFFFF']);
  assert.deepEqual(edged(false), ['#000000', null, null, null]);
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
  for (const fields of [{ primary: '#123456' }, { pattern: 'dots' }, { stripes: 999 }, { stripes: 4.5 }, { width: '1' }, { width: 4 }, { width: 96 }, { width: 50.5 }, { primaryOpacity: 4 }, { secondaryOpacity: 101 }, { edgesOpacity: 100 }, { stripes: 23 }, { sleevesOpacity: null }, { extra: 1 }]) assert.ok(!validateKits(club, change(fields)), JSON.stringify(fields));
  for (const fields of [{ stripes: 4 }, { stripes: 20 }, { shortsStripes: 4 }, { shortsStripes: 20 }, { width: 5 }, { width: 95 }, { width: 37 }, { primaryOpacity: 5 }, { sideColorOpacity: 100 }]) assert.ok(validateKits(club, change(fields)), JSON.stringify(fields));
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
  state.change('home', 'secondaryOpacity', 40); assert.equal(toRender(state.kit('home')).opacity.secondary, 40); assert.equal(state.dirty(), true);
});
test('the shorts have a pattern of their own, and kits saved before keep plain shorts', () => {
  assert.ok(SHORTS_PATTERNS.every(p => PATTERNS.includes(p))); assert.ok(!SHORTS_PATTERNS.includes('yoke'));
  const old = Object.fromEntries(Object.entries(defaultKits(club)).map(([slot, kit]) => [slot, kit && Object.fromEntries(Object.entries(kit).filter(([k]) => !/^(shorts(Pattern|Secondary|Stripes|Width)|side(Style|Width))/.test(k)))]));
  assert.ok(!('shortsPattern' in old.home));
  assert.deepEqual(validateKits(club, old), defaultKits(club));
  const { sideColor, ...missing } = old.home; assert.ok(sideColor); assert.ok(!validateKits(club, { ...old, home: missing }));
  const state = createState(club, old); assert.equal(state.dirty(), false);
  for (const pattern of SHORTS_PATTERNS) {
    state.change('home', 'shortsPattern', pattern); const kit = state.kit('home');
    assert.ok(validateKits(club, state.kits()), pattern); assert.equal(kit.pattern, 'solid', 'the shirt stays as it is');
    assert.equal(toRender(kit).shortsPattern, pattern);
    state.change('away', 'pattern', pattern); assert.deepEqual([kit.shortsStripes, kit.shortsWidth], [state.kit('away').stripes, state.kit('away').width], pattern);
  }
  const kits = defaultKits(club);
  for (const fields of [{ shortsPattern: 'yoke' }, { shortsStripes: 4.5 }, { shortsWidth: 96 }, { shortsSecondary: '#123456' }, { shortsSecondaryOpacity: 4 }]) assert.ok(!validateKits(club, { ...kits, home: { ...kits.home, ...fields } }), JSON.stringify(fields));
});
test('shorts hem has independent controls and old kits keep their appearance', () => {
  const state = createState(club), kit = state.kit('home');
  assert.deepEqual([kit.sideStyle, kit.sideWidth, toRender(kit).shortsHem], ['single', 20, kit.edges]);
  for (const style of SIDE_STYLES) { state.change('home', 'sideStyle', style); assert.equal(toRender(state.kit('home')).shortsSideStyle, style); assert.ok(validateKits(club, state.kits()), style); assert.ok(languages.every(code => translate(code, style) !== style), style); }
  state.change('home', 'edges', '#000000');
  assert.equal(toRender(state.kit('home')).hem, '#000000');
  assert.equal(toRender(state.kit('home')).shortsHem, kit.shortsEdgeColor);
  state.change('home', 'shortsEdgeColor', '#FFFFFF');
  state.change('home', 'hem', false);
  assert.equal(toRender(state.kit('home')).hem, null);
  assert.equal(toRender(state.kit('home')).shortsHem, '#FFFFFF');
  state.change('home', 'shortsEdge', false);
  assert.equal(toRender(state.kit('home')).shortsHem, null);
  const kits = defaultKits(club);
  for (const fields of [{ sideStyle: 'dots' }, { sideWidth: 4 }, { sideWidth: 96 }, { hem: 1 }, { shortsEdge: 1 }, { shortsEdgeColor: '#123456' }, { edgesOpacity: 50 }]) assert.ok(!validateKits(club, { ...kits, home: { ...kits.home, ...fields } }), JSON.stringify(fields));
  const old = Object.fromEntries(Object.entries(kits).map(([slot, item]) => {
    if (!item) return [slot, null];
    const { shortsEdge, shortsEdgeColor, ...rest } = item;
    return [slot, { ...rest, shortsHem: false, shortsHemColor: '#FFFFFF' }];
  }));
  assert.deepEqual(storedKits(club, old), kits); assert.deepEqual(createState(club, old).kits(), kits);
  const oldOff = structuredClone(old); oldOff.home.hem = false;
  assert.equal(toRender(storedKits(club, oldOff).home).shortsHem, null);
});
test('new neutral colours are labelled and survive kit validation and rendering', () => {
  for (const colour of ['#B08D57', '#D8C49A', '#D5D9DC', '#788087', '#F2EBDD', '#292725']) {
    assert.ok(languages.every(code => translate(code, neutrals[colour]) !== neutrals[colour]), colour);
    const kits = defaultKits(club);
    kits.home.sponsorColor = colour;
    kits.home.sponsorPatch = true;
    kits.home.sponsorPatchColor = colour;
    assert.ok(validateKits(club, kits), colour);
    assert.equal(toRender(storedKits(club, kits).home).sponsorColor, colour);
    assert.equal(toRender(storedKits(club, kits).home).sponsorPatch, colour);
  }
});
test('goalkeepers wear a plain shirt in their own colours, with the club colours on the edges', () => {
  const kits = defaultKits(club), start = kits.goalkeeper, clubs = JSON.parse(readFileSync(new URL('../data/clubs.json', import.meta.url), 'utf8'));
  assert.deepEqual(palette(club, 'goalkeeper'), [...Object.keys(keeperColors), ...Object.keys(neutrals)]);
  for (const field of ['edges', 'sideColor']) assert.deepEqual(palette(club, 'goalkeeper', field), palette(club, 'home'), field);
  assert.ok(Object.values(keeperColors).every(name => labelRows[name]?.length === languages.length));
  // Every club starts with a valid goalkeeper nobody can mistake for a teammate.
  for (const each of clubs) { const state = createState(each); assert.ok(validateKits(each, state.kits())); assert.ok(keeperColors[state.kit('goalkeeper').primary]); assert.deepEqual(state.keeperClashes(), [], each.primaryName); }
  // The edges and the side stripes start in the club's primary colour.
  for (const each of clubs) { const { edges, sideColor } = defaultKits(each).goalkeeper; assert.deepEqual([edges, sideColor], Array(2).fill(each.primaryColor.toUpperCase())); }
  const keeper = fields => ({ ...kits, goalkeeper: { ...start, ...fields } });
  for (const fields of [{ primary: '#A52332' }, { edges: '#EC3F8C' }, { sideColor: '#EC3F8C' }, { pattern: 'vertical' }, { shortsPattern: 'checks' }, { sleeves: '#000000' }, { sleevesOpacity: 50 }, { shortsColor: '#000000' }, { shortsColorOpacity: 50 }]) assert.ok(!validateKits(club, keeper(fields)), JSON.stringify(fields));
  assert.ok(validateKits(club, keeper({ edges: '#A52332', side: true, sideStyle: 'triple', sideColor: '#D5AA46', sideColorOpacity: 40 })));
  // Sleeves and shorts always go with the shirt, in colour and in opacity.
  const state = createState(club); state.change('goalkeeper', 'primary', '#4DB4EA'); state.change('goalkeeper', 'primaryOpacity', 90); state.change('goalkeeper', 'shortsPattern', 'checks');
  const { sleeves, sleevesOpacity, shortsColor, shortsColorOpacity, shortsPattern } = state.kit('goalkeeper');
  assert.deepEqual([sleeves, sleevesOpacity, shortsColor, shortsColorOpacity, shortsPattern], ['#4DB4EA', 90, '#4DB4EA', 90, 'solid']);
  // Kits saved under the old rules still open; only what is no longer allowed changes.
  assert.deepEqual(storedKits(club, keeper({ pattern: 'sash', primary: '#A52332', sleeves: '#C0C0C0', shortsPattern: 'vertical', shortsColor: '#000000', edges: '#FFFFFF' })), keeper({ edges: '#FFFFFF' }));
  assert.deepEqual(storedKits(club, keeper({ edges: '#EC3F8C', sideColor: '#4DB4EA' })), kits);
  for (const fields of [{ primary: '#123456' }, { pattern: 'dots' }, { shortsPattern: 'dots' }, { primaryOpacity: 4 }, { extra: 1 }]) assert.equal(storedKits(club, keeper(fields)), null);
  assert.equal(storedKits(club, null), null); assert.equal(storedKits(club, { ...kits, goalkeeper: null }), null);
});
test('a goalkeeper who could be mistaken for a player cannot be saved', () => {
  const state = createState(club), set = (slot, fields) => { for (const [key, value] of Object.entries(fields)) state.change(slot, key, value); };
  const refused = slots => { assert.deepEqual(state.keeperClashes(), slots); assert.equal(Boolean(validateKits(club, state.kits())), !slots.length); };
  // The home shirt is red (#A52332): a brighter red is the same colour to a spectator, blue is not.
  set('goalkeeper', { primary: '#D3262F' }); refused(['home']);
  set('goalkeeper', { primary: '#4DB4EA' }); refused([]); assert.deepEqual(state.keeperClashes('#D3262F'), ['home']);
  // One of two stripes is enough; a thin sash or the sleeves alone are not.
  set('home', { primary: '#FFFFFF', pattern: 'vertical', secondary: '#A52332' }); assert.deepEqual(state.keeperClashes('#D3262F'), ['home']);
  set('home', { pattern: 'sash', width: 20 }); assert.deepEqual(state.keeperClashes('#D3262F'), []);
  set('home', { pattern: 'solid', sleeves: '#A52332' }); assert.deepEqual(state.keeperClashes('#D3262F'), []);
  // So faint that it turns white, any colour looks like the white shirt.
  set('goalkeeper', { primaryOpacity: 10 }); refused(['home']); set('goalkeeper', { primaryOpacity: 100 }); refused([]);
  // A change to a player's kit counts too, the third one included; resetting the goalkeeper always finds a free colour.
  set('goalkeeper', { primary: '#FFFFFF' }); state.createThird(); refused(['home', 'third']);
  const unsafe = state.kits(); state.reset('goalkeeper'); refused([]);
  // Stored before this rule, such a kit opens in a free colour.
  assert.ok(validateKits(club, storedKits(club, unsafe)));
});
test('sleeves alike the shirt follow its opacity, and stop once they differ', () => {
  const state = createState(club), sleeves = () => state.kit('home').sleevesOpacity;
  state.change('home', 'primaryOpacity', 60); assert.equal(sleeves(), 60);
  state.change('home', 'sleevesOpacity', 80); state.change('home', 'primaryOpacity', 30); assert.equal(sleeves(), 80);
});
test('collar, cuffs and hem have no opacity and counts reach 21', () => {
  const state = createState(club);
  assert.throws(() => state.change('home', 'edgesOpacity', 40), /Invalid field/);
  assert.ok(!('edges' in toRender(state.kit('home')).opacity));
  state.change('home', 'pattern', 'vertical'); state.change('home', 'stripes', 21); assert.ok(validateKits(club, state.kits()));
});
test('even shirt and shorts counts survive saving and rendering options', () => {
  for (let count = 4; count <= 20; count += 2) {
    const state = createState(club);
    state.change('home', 'pattern', 'vertical'); state.change('home', 'stripes', count);
    state.change('home', 'shortsPattern', 'vertical'); state.change('home', 'shortsStripes', count);
    const kits = state.kits(), valid = validateKits(club, kits), restored = storedKits(club, kits);
    assert.ok(valid && restored, `count ${count}`);
    assert.deepEqual([restored.home.stripes, restored.home.shortsStripes], [count, count]);
    assert.deepEqual([toRender(restored.home).stripes, toRender(restored.home).shortsStripes], [count, count]);
  }
});
test('shirts that are easy to mix up are reported on both sides, and never block saving', () => {
  const state = createState(club), wear = (slot, fields) => { for (const [key, value] of Object.entries(fields)) state.change(slot, key, value); };
  const [white, silver, black, red, gold] = ['#FFFFFF', '#C0C0C0', '#000000', '#A52332', '#D5AA46'];
  const plain = colour => ({ pattern: 'solid', primary: colour, primaryOpacity: 100, sleeves: colour });
  const stripes = (one, two) => ({ pattern: 'vertical', primary: one, secondary: two });
  const close = (a, b) => { wear('home', a); wear('away', b); const [there, back] = [state.similar('home').includes('away'), state.similar('away').includes('home')]; assert.equal(there, back); return there; };
  assert.ok(close(plain(red), plain(red))); assert.ok(close(plain(white), plain(silver)));
  assert.ok(!close(plain(white), plain(black))); assert.ok(!close(plain(red), plain(gold)));
  // The same stripes the other way round still look the same; half of the shirt in another colour does not.
  assert.ok(close(stripes(black, white), stripes(white, black))); assert.ok(!close(stripes(red, white), plain(white)));
  // A thin sash or a faint second colour is not enough to tell two shirts apart.
  assert.ok(close({ ...plain(white), pattern: 'sash', secondary: red, width: 20 }, plain(white)));
  assert.ok(close({ ...stripes(white, black), secondaryOpacity: 10 }, plain(white)));
  assert.ok(validateKits(club, state.kits()));
  state.createThird(); assert.ok(state.similar('third').includes('home')); state.removeThird(); assert.deepEqual(state.similar('third'), []);
});
test('undo and redo walk through every edit, one slider drag at a time', () => {
  const state = createState(club), start = state.kits();
  assert.ok(!state.canUndo() && !state.canRedo()); assert.equal(state.undo(), null); assert.equal(state.redo(), null);
  state.change('home', 'primary', start.home.primary); assert.ok(!state.canUndo(), 'choosing the same colour is not an edit');
  state.change('away', 'pattern', 'sash');
  for (const v of [36, 40, 60]) state.change('away', 'width', v);
  state.settle(); state.change('away', 'width', 70); state.createThird();
  const end = state.kits();
  assert.equal(state.undo(), 'third'); assert.equal(state.kit('third'), null);
  assert.equal(state.undo(), 'away'); assert.equal(state.kit('away').width, 60);
  assert.equal(state.undo(), 'away'); assert.equal(state.kit('away').width, 50);
  assert.equal(state.undo(), 'away'); assert.deepEqual(state.kits(), start); assert.ok(!state.canUndo() && !state.dirty());
  while (state.canRedo()) state.redo(); assert.deepEqual(state.kits(), end);
  state.undo(); state.reset('away'); assert.ok(!state.canRedo(), 'a new edit replaces what was undone');
  assert.equal(state.undo(), 'away'); assert.equal(state.kit('away').width, 70);
  // Saving does not lose the way back.
  state.markSaved(state.kits()); assert.ok(!state.dirty() && state.canUndo()); state.undo(); assert.ok(state.dirty());
});

test('sponsor choice is shared, colours remain independent and older kits stay readable', () => {
  const old = Object.fromEntries(Object.entries(defaultKits(club)).map(([slot, kit]) => {
    if (!kit) return [slot, null];
    const { sponsor, sponsorColor, ...legacy } = kit;
    return [slot, legacy];
  }));
  const legacy = storedKits(club, old);
  assert.equal(legacy.home.sponsor, 'none');
  assert.equal(defaultKits(club).home.sponsor, 'football-conductor');
  assert.equal(defaultKits(club).home.sponsorColor, '#FFFFFF');
  assert.equal(defaultKits({ ...club, primaryColor: '#ffffff' }).home.sponsorColor, '#333333');
  for (const [name, colour] of [['football-conductor-white', '#FFFFFF'], ['football-conductor-graphite', '#333333']]) {
    const oldVersion = structuredClone(old); oldVersion.home.sponsor = name;
    assert.equal(storedKits(club, oldVersion).home.sponsor, 'football-conductor');
    assert.equal(storedKits(club, oldVersion).home.sponsorColor, colour);
  }
  const state = createState(club, old);
  assert.equal(state.dirty(), false);
  state.createThird(); assert.equal(state.kit('third').sponsor, 'none'); state.removeThird();
  state.change('home', 'sponsor', 'football-conductor');
  state.change('home', 'sponsorColor', '#A52332');
  assert.equal(state.kit('away').sponsor, 'football-conductor');
  assert.notEqual(state.kit('away').sponsorColor, '#A52332');
  assert.equal(validateKits(club, state.kits()).home.sponsorColor, '#A52332');
  state.markSaved(state.kits());
  assert.equal(createState(club, storedKits(club, state.kits())).kit('home').sponsorColor, '#A52332');
  state.change('home', 'sponsorColor', '#123456'); assert.equal(validateKits(club, state.kits()), null);
  state.change('home', 'sponsorColor', '#FFFFFF'); state.change('home', 'sponsor', 'unknown');
  assert.equal(validateKits(club, state.kits()), null);
  assert.deepEqual(palette(club, 'goalkeeper', 'sponsorColor'), palette(club, 'home'));
});

test('reset restores the saved kit and its shared sponsor while preserving other colours', () => {
  const state = createState(club);
  state.change('home', 'sponsor', 'valdora');
  state.change('away', 'sponsorColor', '#000000');
  state.change('home', 'pattern', 'vertical');
  state.markSaved(state.kits());
  const saved = state.kit('home');
  state.change('home', 'pattern', 'sash');
  state.change('away', 'manufacturer', null);
  state.change('away', 'sponsor', 'caiuna');
  state.change('away', 'sponsorColor', '#FFFFFF');
  state.createThird();
  state.reset('home');
  assert.deepEqual(state.kit('home'), saved);
  for (const slot of ['away', 'goalkeeper', 'third']) {
    assert.equal(state.kit(slot).sponsor, 'valdora');
    assert.equal(state.kit(slot).manufacturer, saved.manufacturer);
  }
  assert.equal(state.kit('away').sponsorColor, '#FFFFFF');
  state.undo(); assert.equal(state.kit('away').sponsor, 'caiuna');
  state.redo(); assert.equal(state.kit('third').sponsor, 'valdora');
});

test('existing differing sponsors remain readable but new saves require one shared sponsor', () => {
  const previous = defaultKits(club);
  previous.away.sponsor = 'caiuna';
  assert.equal(storedKits(club, previous).away.sponsor, 'caiuna');
  assert.equal(validateKits(club, previous), null);
  const state = createState(club, previous);
  state.change('away', 'sponsor', 'caiuna');
  assert.ok(validateKits(club, state.kits()));
});

test('all national sponsors are selectable by any club and resolve to local artwork', () => {
  assert.equal(SPONSOR_CATALOG[0].id, 'football-conductor');
  const countries = ['BR','DE','ENG','ES','FR','IT','NL','PT'];
  for (const country of countries) assert.equal(SPONSOR_CATALOG.filter(item => item.country === country).length, 3, country);
  assert.deepEqual(SPONSOR_CATALOG.slice(1).map(item => item.name), [...SPONSOR_CATALOG.slice(1).map(item => item.name)].sort());
  const state = createState(club);
  for (const brand of SPONSOR_CATALOG) {
    assert.equal(sponsorById(brand.id), brand);
    assert.ok(readFileSync(new URL('..' + brand.src, import.meta.url)).length > 0, brand.id);
    state.change('home', 'sponsor', brand.id);
    assert.equal(validateKits(club, state.kits()).home.sponsor, brand.id);
    assert.equal(storedKits(club, state.kits()).home.sponsor, brand.id);
    assert.equal(toRender(state.kit('home')).sponsorId, brand.id);
  }
  assert.equal(sponsorById('unknown'), null);
});

test('manufacturer is shared, version compatible and validated', () => {
  const state = createState(club);
  const old = Object.fromEntries(Object.entries(state.kits()).map(([slot, kit]) => [slot, kit && Object.fromEntries(Object.entries(kit).filter(([key]) => key !== 'manufacturer'))]));
  assert.deepEqual(storedKits(club, old), defaultKits(club));
  state.change('away', 'manufacturer', 'arveno');
  assert.ok(validateKits(club, state.kits()));
  assert.ok(storedKits(club, state.kits()));
  assert.equal(state.kit('home').manufacturer, 'arveno');
  state.createThird(); state.reset('home');
  assert.ok(validateKits(club, state.kits()));
  const invalid = state.kits(); invalid.away.manufacturer = 'unknown';
  assert.equal(validateKits(club, invalid), null);
});


test('approved manufacturer choices retain their artwork and fonts', () => {
  assert.equal(manufacturerLogo('arveno', '#ffffff').src, '/assets/kit-manufacturers/aurex.svg');
  assert.equal(manufacturerLogo('veltra', '#ffffff').src, '/assets/kit-manufacturers/veldor.svg');
  assert.equal(manufacturerLogo('caldera', '#ffffff').src, '/assets/kit-manufacturers/cortan.svg');
  assert.equal(MANUFACTURERS.caldera.fontFile, 'DejaVuSerifCondensed-Bold.ttf');
  assert.equal(MANUFACTURERS.veltra.fontFile, 'LiberationSans-Bold.ttf');
});


test('manufacturer and commercial sponsor use the selected colour', () => {
  for (const colour of ['#FFFFFF', '#A52332', '#000000']) {
    const commercial = sponsorLogo('football-conductor', colour);
    for (const id of Object.keys(MANUFACTURERS)) {
      const technical = manufacturerLogo(id, colour);
      assert.equal(commercial.colour, colour);
      if (technical.ink) assert.equal(technical.ink, colour);
      else assert.ok(decodeURIComponent(technical.src).includes(`fill="${colour}"`));
    }
  }
  assert.equal(manufacturerLogo('arveno', 'red'), null);
});


test('each canonical club gets a stable manufacturer without overwriting saved choices',()=>{
  const clubs=JSON.parse(readFileSync(new URL('../data/clubs.json',import.meta.url),'utf8')), counts=new Map();
  for(const entry of clubs){
    const selected=defaultManufacturer(entry), kits=defaultKits(entry), key=entry.countryId+'-'+entry.clubId;
    assert.ok(Object.hasOwn(MANUFACTURERS,selected),key);
    assert.equal(defaultManufacturer({...entry,clubKey:key}),selected,key);
    assert.equal(kits.home.manufacturer,selected,key);
    assert.equal(kits.away.manufacturer,selected,key);
    assert.equal(kits.goalkeeper.manufacturer,selected,key);
    counts.set(selected,(counts.get(selected)??0)+1);
  }
  assert.equal(clubs.length,320);assert.equal(counts.size,4);assert.ok([...counts.values()].every(n=>n>0));
  const kits=defaultKits(club),legacy=Object.fromEntries(Object.entries(kits).map(([slot,kit])=>[slot,kit&&Object.fromEntries(Object.entries(kit).filter(([key])=>key!=='manufacturer'))]));
  const before=JSON.stringify(legacy), restored=storedKits(club,legacy);
  assert.equal(restored.home.manufacturer,defaultManufacturer(club));
  assert.equal(JSON.stringify(legacy),before,'reading older kits never writes to the original');
  const explicit=Object.fromEntries(Object.entries(kits).map(([slot,kit])=>[slot,kit&&{...kit,manufacturer:null}]));
  assert.equal(storedKits(club,explicit).home.manufacturer,null,'an explicit choice is preserved');
  const selected=Object.fromEntries(Object.entries(kits).map(([slot,kit])=>[slot,kit&&{...kit,manufacturer:'veltra'}]));
  assert.equal(storedKits(club,selected).home.manufacturer,'veltra');
});

test('only approved patterns are accepted', () => {
  assert.deepEqual(SHORTS_PATTERNS, ['solid', 'vertical', 'horizontal', 'halves', 'quarters', 'checks', 'diagonal', 'graded', 'stepped', 'gradient', 'halftone', 'fleur', 'anchor', 'hive', 'fishnet', 'mountains', 'railway', 'river', 'tiles', 'prism', 'bricks', 'diamonds', 'diagonalDiamonds']);
  assert.deepEqual(PATTERNS.slice(0, 4), ['solid', 'vertical', 'split2', 'split3']);
  assert.ok(!PATTERNS.includes('staggered'));
  assert.ok(!PATTERNS.includes('triangles'));
  assert.ok(!PATTERNS.includes('geometric'));
  for (const name of ['zigzag', 'saltire', 'diagonalHalves']) {
    assert.ok(!PATTERNS.includes(name));
    const kits = defaultKits(club); kits.home.pattern = name;
    assert.equal(validateKits(club, kits), null); assert.equal(storedKits(club, kits), null);
  }
  for (const name of ['diamonds', 'diagonal', 'twin', 'gradient', 'outlined', 'waves', 'floral', 'lion', 'fleur']) assert.ok(PATTERNS.includes(name));
  const kits = defaultKits(club); kits.home.shortsPattern = 'sash';
  assert.equal(validateKits(club, kits), null); assert.equal(storedKits(club, kits), null);
  kits.home.shortsPattern = 'chevron';
  assert.equal(validateKits(club, kits), null); assert.equal(storedKits(club, kits), null);
});


test('halves can reverse sleeves without adding a separate pattern', async () => {
  const { sleeveChoices } = await import('../kit-editor/kit-model.mjs');
  const state = createState(club); state.change('home', 'pattern', 'halves');
  assert.ok(sleeveChoices('halves').includes('reversed'));
  assert.ok(sleeveChoices('quarters').includes('reversed'));
  assert.ok(!sleeveChoices('vertical').includes('reversed'));
  state.change('home', 'sleevesStyle', 'reversed');
  assert.equal(toRender(state.kit('home')).reverseSleeves, true);
  assert.ok(validateKits(club, state.kits()));
  state.change('home', 'pattern', 'quarters');
  assert.equal(state.kit('home').sleevesStyle, 'reversed');
  assert.equal(toRender(state.kit('home')).reverseSleeves, true);
  assert.equal(storedKits(club, state.kits()).home.sleevesStyle, 'reversed');
  assert.ok(validateKits(club, state.kits()));
  state.change('home', 'pattern', 'vertical');
  assert.equal(state.kit('home').sleevesStyle, null);
  assert.ok(validateKits(club, state.kits()));
});

test('new halves and quarters start with reversed sleeves without altering saved choices or shirt colours', () => {
  for (const pattern of ['halves', 'quarters']) {
    const state = createState(club);
    state.change('home', 'primary', '#000000');
    state.change('home', 'secondary', '#FFFFFF');
    state.change('home', 'pattern', pattern);
    assert.equal(state.kit('home').sleevesStyle, 'reversed');
    assert.deepEqual([state.kit('home').primary, state.kit('home').secondary], ['#000000', '#FFFFFF']);
    state.change('home', 'sleevesStyle', 'follow');
    state.change('home', 'pattern', pattern);
    assert.equal(state.kit('home').sleevesStyle, 'follow');
    const saved = state.kits(); saved.home.sleevesStyle = null;
    const read = createState(club, storedKits(club, saved));
    assert.equal(toRender(read.kit('home')).reverseSleeves, false);
  }
});

test('choosing a shirt pattern never changes the selected colours or their opacity', () => {
  const state = createState(club);
  const fields = ['primary', 'secondary', 'tertiary', 'quaternary', 'primaryOpacity', 'secondaryOpacity', 'tertiaryOpacity', 'quaternaryOpacity'];
  const before = fields.map(key => state.kit('home')[key]);
  for (const pattern of PATTERNS) {
    state.change('home', 'pattern', pattern);
    assert.deepEqual(fields.map(key => state.kit('home')[key]), before, pattern);
  }
});


test('new patterns are selectable', () => {
  const state = createState(club);
  for (const pattern of ['doubleBand', 'stepped', 'halftone', 'sash2', 'sashLines']) {
    state.change('home', 'pattern', pattern);
    assert.ok(validateKits(club, state.kits()), pattern);
  }
  assert.ok(!PATTERNS.includes('broken'));
  for (const [pattern, width] of [['split2', 67], ['split3', 75]]) { state.change('home', 'pattern', pattern); assert.equal(state.kit('home').width, width); }
  assert.ok(!PATTERNS.includes('toneChecks'));
  assert.ok(!PATTERNS.includes('sideSash'));
  state.change('home', 'pattern', 'doubleBand');
  state.change('home', 'tertiary', '#000000');
  state.change('home', 'tertiaryOpacity', 35);
  assert.equal(toRender(state.kit('home')).tertiary, '#000000');
  assert.equal(toRender(state.kit('home')).opacity.tertiary, 35);
  assert.ok(validateKits(club, state.kits()));
  assert.deepEqual(storedKits(club, state.kits()), state.kits());
  const invalid = state.kits(); invalid.home.tertiary = '#123456';
  assert.equal(validateKits(club, invalid), null);
});


test('horizontal patterns have solid sleeves without a sleeve-style control', async () => {
  const { hasSleevesChoice } = await import('../kit-editor/kit-model.mjs');
  const kit = createState(club).kit('home');
  for (const pattern of ['horizontal', 'band', 'doubleBand', 'graded']) {
    assert.equal(hasSleevesChoice(pattern), false, pattern);
    assert.equal(toRender({ ...kit, pattern, sleevesStyle: 'follow' }).sleeves, kit.sleeves, pattern);
  }
});

test('split stripes and cross expose and preserve all needed colours', () => {
  const state = createState(club);
  for (const [pattern, width] of [['split2', 67], ['split3', 75], ['cross2', 35], ['sash2', 50]]) {
    state.change('home', 'pattern', pattern);
    assert.equal(state.kit('home').width, width);
    state.change('home', 'tertiary', '#000000');
    if (pattern === 'split3') { state.change('home', 'quaternary', '#808080'); state.change('home', 'quaternaryOpacity', 35); }
    assert.ok(validateKits(club, state.kits()), pattern);
    assert.deepEqual(storedKits(club, state.kits()), state.kits());
  }
  state.change('home', 'pattern', 'split3'); state.change('home', 'quaternary', '#123456');
  assert.equal(validateKits(club, state.kits()), null);
});


test('sash defaults and opaque sponsor background are saved independently', () => {
  const state = createState(club);
  for (const pattern of ['sash', 'sash2', 'sashLines', 'fanSash']) {
    state.change('home', 'pattern', pattern);
    assert.equal(state.kit('home').width, 50, pattern);
  }
  assert.equal(toRender(state.kit('home')).sponsorPatch, null);
  state.change('home', 'sponsorPatch', true);
  state.change('home', 'sponsorPatchColor', '#000000');
  const kits = state.kits();
  assert.ok(validateKits(club, kits));
  assert.deepEqual(storedKits(club, kits), kits);
  assert.equal(toRender(kits.home).sponsorPatch, '#000000');
  assert.equal(toRender(kits.away).sponsorPatch, null);
  const invalid = structuredClone(kits); invalid.home.sponsorPatchColor = '#123456';
  assert.equal(validateKits(club, invalid), null);
  invalid.home.sponsorPatchColor = '#000000'; invalid.home.sponsorPatch = 1;
  assert.equal(validateKits(club, invalid), null);
});

test('fan sash has no sleeve style choice and the new shorts patterns can be saved', async () => {
  const { hasSleevesChoice } = await import('../kit-editor/kit-model.mjs'), state = createState(club);
  assert.equal(hasSleevesChoice('fanSash'), false);
  state.change('home', 'pattern', 'fanSash');
  assert.equal(toRender(state.kit('home')).sleeves, state.kit('home').sleeves);
  for (const pattern of ['gradient', 'hive', 'fishnet', 'stepped']) {
    state.change('home', 'shortsPattern', pattern);
    assert.ok(validateKits(club, state.kits()), pattern);
    assert.equal(storedKits(club, state.kits()).home.shortsPattern, pattern);
  }
});


test('stepped gradients start with eleven steps on both shirt and shorts', () => {
  const state = createState(club);
  state.change('home', 'pattern', 'stepped');
  assert.equal(state.kit('home').stripes, 11);
  state.change('home', 'shortsPattern', 'stepped');
  assert.equal(state.kit('home').shortsStripes, 11);
  assert.ok(validateKits(club, state.kits()));
});


test('review proposals can be loaded as unsaved edits and undone', () => {
  const clubs = JSON.parse(readFileSync(new URL('../data/clubs.json', import.meta.url), 'utf8'));
  const reviewed = clubs.filter(hasReviewKits);
  const countries = ['BR', 'DE', 'ENG', 'ES', 'FR', 'IT', 'NL', 'PT'];
  const expected = countries.flatMap(country => Array.from({ length: 16 }, (_, index) => `${country}-${index + 1}`));
  assert.deepEqual(reviewed.map(club => `${club.countryId}-${club.clubId}`).sort(), expected.sort());
  for (const club of reviewed) {
    const proposal = reviewKits(club);
    assert.ok(validateKits(club, proposal), club.primaryName);
    const state = createState(club, defaultKits(club));
    const before = state.kits();
    state.loadProposal();
    assert.deepEqual(state.kits(), proposal);
    assert.deepEqual(state.similar('home'), club.countryId === 'DE' && club.clubId === 11 ? ['away'] : [], club.primaryName);
    assert.deepEqual(state.similar('away'), club.countryId === 'DE' && club.clubId === 11 ? ['home'] : [], club.primaryName);
    assert.equal(state.dirty(), true);
    state.undo();
    assert.deepEqual(state.kits(), before);
    assert.equal(state.dirty(), false);
  }
});

test('loading a proposal is a no-op for a club outside the batch', () => {
  const state = createState({ countryId: 'DE', clubId: 17, primaryColor: '#9B2E35', secondaryColor: '#181818' });
  const before = state.kits();
  state.loadProposal();
  assert.deepEqual(state.kits(), before);
  assert.equal(state.canUndo(), false);
});

test('shorts side stripes start at width 20 for single, double and triple', () => {
  const state = createState(club);
  assert.equal(state.kit('home').sideWidth, 20);
  for (const [style, expected] of [['double', 20], ['triple', 20], ['wedge', 60], ['single', 20]]) {
    state.change('home', 'sideStyle', style);
    assert.equal(state.kit('home').sideWidth, expected, style);
  }
});

test('mirror is available for directional patterns and defaults to false for older kits', () => {
  const supported = ['sash', 'sash2', 'sashLines', 'fanSash', 'diagonal', 'etched', 'diagonalDiamonds', 'waves', 'floral', 'lion', 'bear', 'staircase', 'mountains', 'sail', 'railway', 'river', 'sunburst', 'gradient', 'stepped'];
  for (const pattern of PATTERNS) assert.equal(hasMirror(pattern), supported.includes(pattern), pattern);
  const state = createState(club);
  state.change('home', 'pattern', 'sash');
  assert.equal(state.kit('home').mirror, false);
  state.change('home', 'mirror', true);
  assert.equal(toRender(state.kit('home')).mirror, true);
  assert.ok(validateKits(club, state.kits()));
  assert.ok(!validateKits(club, { ...state.kits(), home: { ...state.kit('home'), mirror: 'yes' } }));
  state.change('home', 'pattern', 'vertical');
  assert.equal(state.kit('home').mirror, false);
  const legacy = structuredClone(defaultKits(club));
  for (const slot of ['home', 'away', 'goalkeeper']) { delete legacy[slot].mirror; delete legacy[slot].shortsMirror; }
  assert.equal(storedKits(club, legacy).home.mirror, false);
  assert.equal(storedKits(club, legacy).home.shortsMirror, false);
  for (const pattern of SHORTS_PATTERNS) assert.equal(hasShortsMirror(pattern), pattern === 'diagonalDiamonds', pattern);
  state.change('home', 'shortsPattern', 'diagonalDiamonds');
  assert.equal(state.kit('home').shortsMirror, false);
  assert.equal(toRender(state.kit('home')).shortsMirror, false);
  state.change('home', 'shortsMirror', true);
  assert.equal(toRender(state.kit('home')).shortsMirror, true);
  assert.ok(validateKits(club, state.kits()));
  assert.ok(!validateKits(club, { ...state.kits(), home: { ...state.kit('home'), shortsMirror: 'yes' } }));
  state.change('home', 'shortsPattern', 'solid');
  assert.equal(state.kit('home').shortsMirror, false);
});

test('new motif and retro geometric patterns validate cleanly on shirts and approved shorts', () => {
  const shortsAllowed = ['fleur', 'anchor', 'mountains', 'railway', 'river', 'tiles', 'prism', 'bricks', 'diagonalDiamonds'];
  for (const pattern of ['waves', 'floral', 'lion', 'bear', 'oak', 'pine', 'mountains', 'sail', 'railway', 'river', 'fleur', 'anchor', 'tiles', 'prism', 'chevron3', 'mosaic', 'argyle', 'bricks', 'sunburst', 'collarRays', 'diagonalDiamonds']) {
    assert.ok(PATTERNS.includes(pattern), pattern);
    assert.equal(SHORTS_PATTERNS.includes(pattern), shortsAllowed.includes(pattern), pattern);
    const state = createState(club);
    if (['lion', 'oak', 'pine', 'mountains', 'river'].includes(pattern)) {
      state.change('home', 'pattern', 'vertical');
      state.change('home', 'sleevesStyle', 'solid');
    }
    state.change('home', 'pattern', pattern);
    if (['lion', 'oak', 'pine', 'mountains', 'river', 'fleur', 'anchor', 'tiles', 'prism', 'mosaic', 'argyle', 'bricks', 'diagonalDiamonds'].includes(pattern)) {
      assert.equal(toRender(state.kit('home')).sleeves, 'pattern', pattern);
    }
    if (['floral', 'lion', 'bear', 'oak', 'pine', 'mountains', 'sail', 'railway', 'river'].includes(pattern)) {
      assert.equal(state.kit('home').width, 50, pattern);
    }
    if (hasMirror(pattern)) state.change('home', 'mirror', true);
    if (shortsAllowed.includes(pattern)) state.change('home', 'shortsPattern', pattern);
    assert.ok(validateKits(club, state.kits()), pattern);
  }
});
