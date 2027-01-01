import { sponsorById, sponsorLogo } from '/assets/sponsor-catalog.mjs';
/** Admin Kit Editor: choose a club, edit its kits on a real player photo and save them. */
import { MANUFACTURERS, SPONSORS, PATTERNS, RANGES, SHORTS_PATTERNS, SIDE_STYLES, sleeveChoices, createState, countLabel, hasCount, hasMirror, hasOpacity, hasReviewKits, hasShortsMirror, hasSleevesChoice, hasWidth, isPlain, keeperColors, languages, neutrals, opacityOf, palette, patchChoices, sleevesStyle, toRender, translate } from './kit-model.mjs';
import { engineLoop } from '/assets/kit-worker.mjs';
import { segment } from '/assets/kit-garment.mjs';
import { manufacturerLogo, logoPixels, photoPixels } from '/assets/kit-images.mjs';
import { announce, followLanguage, pageTitle, refusal, request } from './local-tool.mjs';

const host = document.getElementById('app-admin'), root = host.querySelector('[data-admin-kits]');
const $ = name => root.querySelector('[data-kit="' + name + '"]');
const { crests, competitions } = JSON.parse($('data').textContent), withCrest = new Set(crests);
const crestOf = c => withCrest.has(c.clubKey) ? '/assets/clubs/' + c.clubKey.replace('-', '/') + '/crest.svg' : null;
const patchOf = id => { const found = competitions.find(c => c.id === id); return found ? { src: '/assets/competitions/' + found.id + '/primary.svg', cloth: found.cloth } : null; };
const photoOf = id => '/assets/players/portraits/' + id + '.webp';
const sampleFonts = new Map();
async function sampleNumber(manufacturer, colour) {
  const entry = MANUFACTURERS[manufacturer];
  if (!entry?.fontFile) return null;
  let loaded = sampleFonts.get(manufacturer);
  if (!loaded) { loaded = new FontFace('kit-sample-' + manufacturer, `url(/__fc_kit_editor__/fonts/${entry.fontFile})`).load().then(font => { document.fonts.add(font); return font; }); sampleFonts.set(manufacturer, loaded); }
  await loaded;
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 120;
  const ctx = canvas.getContext('2d'); ctx.font = `100px kit-sample-${manufacturer}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText('10', 80, 60);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
let clubs = [], club, state, version = 0, storable = true, players = [], signed = false, player = null;
let slot = 'home', openSection = 'shirt', patch = null, note = '', gateKey = 'checking', working = false, switching = false, opening = 0;
const lang = () => languages.includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
const t = key => translate(lang(), key);
const element = (tag, attrs = {}, text = '') => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.textContent = text; return el; };
const chevron = '<svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const playerName = () => player === null ? '' : players.find(p => p.id === player)?.name || t('player') + ' ' + player;

// One worker for each player: reading a new photo never delays the one on screen.
const status = {}, workers = {};
let inPageRun;
function post(message) {
  if (!inPageRun) {
    try { (workers[message.id] ??= startWorker()).postMessage(message); return; } catch { inPageRun = engineLoop(receive); }
  }
  setTimeout(() => inPageRun(message));
}
function startWorker() {
  const worker = new Worker('/assets/kit-worker.mjs', { type: 'module' });
  worker.onmessage = e => receive(e.data);
  worker.onerror = e => { e.preventDefault(); if (!inPageRun) usePage(); };
  return worker;
}
function usePage() {
  inPageRun = engineLoop(receive);
  for (const id of Object.keys(status)) delete status[id];
  busy = false; draw();
}

let busy = false, again = false, ticket = 0, artCache = {};
// A release-approved asset must also decode and pass the exact garment segmenter.
const compatible = new Map();
async function canWearKit(id) {
  if (!compatible.has(id)) {
    try { compatible.set(id, segment(await photoPixels(photoOf(id))).ok === true); }
    catch { return false; } // A temporary asset failure can be retried on the next club visit.
  }
  return compatible.get(id);
}
async function compatiblePlayers(result, requestTicket) {
  const members = [];
  for (const candidate of result.players) {
    if (requestTicket !== opening) return null;
    if (await canWearKit(candidate.id)) members.push(candidate);
  }
  if (members.length) return { players: members, signed: true };
  for (const candidate of result.fallbackPlayers ?? []) {
    if (requestTicket !== opening) return null;
    if (await canWearKit(candidate.id)) return { players: [candidate], signed: false };
  }
  return { players: [], signed: false };
}

async function load(id) {
  if (status[id]) return;
  status[id] = 'loading';
  try { const { data, width, height } = await photoPixels(photoOf(id)); post({ type: 'load', id, photo: { data, width, height } }); }
  catch { receive({ type: 'load', id, ok: false }); }
}
function receive(message) {
  if (message.type === 'load') {
    status[message.id] = message.ok ? 'ready' : 'failed';
    if (message.id === player) draw();
    return;
  }
  busy = false;
  if (!switching && message.ticket === ticket && message.id === player && state?.kit(slot) && message.pixels) {
    const canvas = $('portrait');
    if (canvas.width !== message.width) { canvas.width = message.width; canvas.height = message.height; }
    canvas.getContext('2d').putImageData(new ImageData(message.pixels, message.width, message.height), 0, 0);
    canvas.dataset.ticket = message.ticket;
    show(null);
  } else if (!switching && message.ticket === ticket && message.id === player && state?.kit(slot) && !message.pixels) show('failed');
  if (again) { again = false; draw(); }
}
// Publish the identity with the matching rendered pixels, never with the next selection.
function show(key) {
  const name = key ? '' : playerName();
  const heading = $('name'), fallback = $('fallback');
  // Keep the exact occupied rows while loading, including wrapped names/notes.
  for (const row of [heading, fallback]) {
    if (key === 'loading') {
      if (row.textContent) {
        row.style.minBlockSize = row.getBoundingClientRect().height + 'px';
        row.classList.add('is-placeholder');
      }
    } else {
      row.style.removeProperty('min-block-size');
      row.classList.remove('is-placeholder');
    }
  }
  heading.textContent = name;
  fallback.textContent = !key && !signed && player !== null ? t('fallbackPlayer') : '';
  $('message').textContent = key ? t(key) : '';
  $('portrait').setAttribute('aria-label', key ? t(key) : name + ' — ' + club.primaryName + ' — ' + t(slot));
  $('portrait').classList.toggle('is-waiting', !!key);
  $('portrait').setAttribute('aria-busy', String(key === 'loading'));
  $('download').disabled = switching || !!key;
}
// One picture at a time: while one is being made only the latest change is kept.
async function draw() {
  if (!state || switching) return;
  const kit = state.kit(slot);
  if (!kit) return show('absent');
  if (player === null) {
    const canvas = $('portrait');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return show('noCompatiblePlayer');
  }
  if (status[player] === 'failed') return show('failed');
  if (status[player] !== 'ready') { show('loading'); load(player); return; }
  if (busy) { again = true; return; }
  busy = true;
  const renderTicket = ++ticket, targetPlayer = player;
  const wanted = toRender(kit), crest = crestOf(club), art = { crest: crest && { src: crest }, patch: patchOf(patch), sponsor: sponsorLogo(kit.sponsor, kit.sponsorColor), manufacturer: manufacturerLogo(kit.manufacturer, kit.sponsorColor) };
  wanted.manufacturer = null;
  for (const [name, logo] of Object.entries(art)) {
    if (!logo) continue;
    try { const key = [logo.src, logo.colour, logo.ink, logo.darkInk].join(':'); const { data, width, height, share } = artCache[key] ??= await logoPixels(logo); wanted[name] = { data, width, height, share }; } catch { /* The shirt is still shown without it. */ }
  }
  if (kit.manufacturer) { try { wanted.number = await sampleNumber(kit.manufacturer, kit.sponsorColor); } catch { /* Keep the kit visible if the sample font is unavailable. */ } }
  post({ type: 'draw', id: targetPlayer, kit: wanted, ticket: renderTicket });
}

// The site's Admin listbox over a native select, which stays the source of truth.
const mountDropdown = window.fcAdminDropdowns(window, 'admin-kits');
let mounted = 0;
function mountSelect(select, searchable = false) { const sync = mountDropdown(select, searchable, mounted++); select.trigger = select.nextElementSibling.querySelector('button'); return sync; }
const pickers = Object.fromEntries(['country', 'club', 'player', 'competition'].map(name => [name, mountSelect($(name), name === 'club')]));
function fill(select, values, selected, display) {
  select.replaceChildren(...values.map(v => element('option', { value: v ?? '' }, display(v)))); select.value = selected ?? ''; select.disabled = !values.length;
}
let fieldDropdowns = [];
// Reuse the site's shared tooltip styling (.app-players-nationality-tooltip) instead of native title popups.
let tooltipTarget = null, tooltipNode = null, tooltipHideTimer = null;
function hideTooltip() {
  if (tooltipTarget) tooltipTarget.removeAttribute('aria-describedby');
  tooltipTarget = null;
  if (!tooltipNode || tooltipNode.hidden) return;
  window.clearTimeout(tooltipHideTimer);
  tooltipNode.classList.add('is-closing');
  tooltipHideTimer = window.setTimeout(() => {
    if (!tooltipTarget && tooltipNode) { tooltipNode.hidden = true; tooltipNode.classList.remove('is-closing'); }
    tooltipHideTimer = null;
  }, 130);
}
function positionTooltip() {
  if (!tooltipTarget || !tooltipNode || tooltipNode.hidden) return;
  const rect = tooltipTarget.getBoundingClientRect(), w = tooltipNode.offsetWidth || 110, h = tooltipNode.offsetHeight || 38;
  tooltipNode.style.left = Math.round(Math.min(window.innerWidth - w - 8, Math.max(8, rect.left + rect.width / 2 - w / 2))) + 'px';
  const above = rect.top - h - 8, below = rect.bottom + 8;
  const placeAbove = above >= 8, placeBelow = !placeAbove && below + h <= window.innerHeight - 8;
  tooltipNode.dataset.placement = placeAbove ? 'above' : placeBelow ? 'below' : (rect.top > window.innerHeight - rect.bottom ? 'above' : 'below');
  tooltipNode.style.top = Math.round(placeAbove ? above : placeBelow ? below : Math.max(8, Math.min(below, window.innerHeight - h - 8))) + 'px';
}
function showTooltip(node) {
  const text = node?.dataset?.kitTooltip;
  if (!text) return hideTooltip();
  if (tooltipTarget && tooltipTarget !== node) tooltipTarget.removeAttribute('aria-describedby');
  tooltipTarget = node;
  if (!tooltipNode) {
    tooltipNode = element('div', { id: 'kit-editor-tooltip', class: 'app-players-nationality-tooltip', role: 'tooltip' });
    tooltipNode.hidden = true; document.body.append(tooltipNode);
  }
  window.clearTimeout(tooltipHideTimer); tooltipHideTimer = null;
  tooltipNode.classList.remove('is-closing');
  tooltipNode.textContent = text; tooltipNode.hidden = false;
  node.setAttribute('aria-describedby', tooltipNode.id);
  positionTooltip();
}
function tooltipHit(event) {
  const direct = event.target?.closest?.('[data-kit-tooltip]');
  if (direct) return direct;
  // Disabled colour swatches do not fire pointer events directly; resolve them from their palette container.
  const paletteBox = event.target?.closest?.('.kit-palette');
  if (!paletteBox) return null;
  const { clientX: x, clientY: y } = event;
  for (const child of paletteBox.children) {
    if (!child.dataset?.kitTooltip) continue;
    const rect = child.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return child;
  }
  return null;
}
root.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch') return;
  const hit = tooltipHit(event);
  if (hit) { if (hit !== tooltipTarget || tooltipNode?.hidden) showTooltip(hit); }
  else if (tooltipTarget) hideTooltip();
});
root.addEventListener('pointerleave', () => hideTooltip());
root.addEventListener('focusin', event => { const node = event.target?.closest?.('[data-kit-tooltip]'); if (node) showTooltip(node); });
root.addEventListener('focusout', event => { if (event.target === tooltipTarget) hideTooltip(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') hideTooltip(); });
document.addEventListener('scroll', hideTooltip, true);
window.addEventListener('resize', hideTooltip);
function colorLabel(value) {
  const roles = [];
  if (value === club.primaryColor.toUpperCase()) roles.push(t('clubPrimary'));
  if (value === club.secondaryColor.toUpperCase()) roles.push(t('clubSecondary'));
  const name = neutrals[value] ?? keeperColors[value];
  if (name) roles.push(t(name));
  return roles.join(' / ') + ' — ' + value;
}
function paletteControl(key, id, labelId, value, change) {
  const root = element('div', { id, class: 'kit-palette', role: 'group', 'aria-labelledby': labelId }), values = palette(club, slot, key);
  const buttons = values.map(v => {
    const label = colorLabel(v);
    const btn = element('button', { type: 'button', class: 'kit-color-choice', 'aria-label': label, 'data-kit-tooltip': label, 'aria-pressed': String(v === value) });
    const sample = element('span', { class: 'kit-color-sample', 'aria-hidden': 'true' }); sample.style.backgroundColor = v;
    btn.append(sample, element('span', { class: 'kit-color-tick', 'aria-hidden': 'true' }, '✓'));
    btn.addEventListener('click', () => { buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(values[i] === v))); change(v); });
    return btn;
  });
  // The goalkeeper cannot take a colour that looks like the players' shirts, at the opacity it has now.
  if (isPlain(slot) && key === 'primary') {
    root.check = () => buttons.forEach((btn, i) => {
      const like = state.keeperClashes(values[i]).map(t), label = colorLabel(values[i]) + (like.length ? ' — ' + t('similar') + ' ' + like.join(', ') : '');
      btn.disabled = like.length > 0; btn.dataset.kitTooltip = label; btn.setAttribute('aria-label', label);
      if (tooltipTarget === btn && tooltipNode && !tooltipNode.hidden) { tooltipNode.textContent = label; positionTooltip(); }
    });
    root.check();
  }
  root.append(...buttons); return root;
}
// A slider and a box for the same number. An empty bar is the smallest value allowed, a full bar the largest.
function sliderControl(id, labelledBy, [min, max, step], value, change) {
  const root = element('div', { class: 'kit-range' }), limits = { min, max, step, 'aria-labelledby': labelledBy };
  const slider = element('input', { id, type: 'range', ...limits, value }), box = element('input', { id: id + '-value', type: 'number', inputmode: 'numeric', ...limits, value });
  root.show = v => { value = v; slider.value = v; slider.style.setProperty('--kit-fill', (v - min) / (max - min)); if (document.activeElement !== box) box.value = v; };
  const set = v => { if (v === value) return; root.show(v); change(v); };
  const allowed = v => v >= min && v <= max && (v - min) % step === 0;
  slider.addEventListener('input', () => set(Number(slider.value)));
  box.addEventListener('input', () => { if (box.value !== '' && allowed(Number(box.value))) set(Number(box.value)); });
  slider.addEventListener('change', () => state.settle()); // One drag is one step to undo.
  // Leaving the box or pressing Enter turns whatever was typed into the nearest value allowed.
  box.addEventListener('change', () => { if (box.value !== '') set(Math.max(min, Math.min(max, min + Math.round((Number(box.value) - min) / step) * step))); box.value = value; state.settle(); });
  root.show(value); root.append(slider, box); return root;
}
function buildFields() {
  hideTooltip();
  for (const sync of fieldDropdowns) sync.dispose();
  fieldDropdowns = [];
  const box = $('sections'), kit = state.kit(slot); box.replaceChildren();
  if (!kit) return;
  const opacity = {};
  const opacityControl = (color, colorId) => {
    const key = opacityOf(color), id = 'kit-field-' + key, captionId = id + '-label', wrap = element('div', { class: 'kit-opacity' });
    opacity[key] = sliderControl(id, colorId + ' ' + captionId, RANGES.opacity, kit[key], v => {
      state.change(slot, key, v); edited();
      // Sleeves alike the shirt follow it: move their slider too.
      if (key === 'primaryOpacity') opacity.sleevesOpacity?.show(state.kit(slot).sleevesOpacity);
    });
    wrap.append(element('label', { id: captionId, for: id }, t('opacity')), opacity[key]); return wrap;
  };
  const field = (parent, key, type) => {
    const id = 'kit-field-' + key, labelId = id + '-label', row = element('div', { class: 'kit-field admin-licenses-field' }), native = type === 'range' || type === 'boolean';
    row.append(element(native ? 'label' : 'span', native ? { id: labelId, for: id } : { id: labelId, class: 'admin-licenses-caption' }, t(key === 'primary' && isPlain(slot) ? 'keeperColor' : key === 'stripes' ? countLabel(kit.pattern) : key === 'shortsStripes' ? countLabel(kit.shortsPattern) : key === 'width' && ['waves', 'band', 'doubleBand', 'yoke', 'horizontal'].includes(kit.pattern) ? 'height' : (key === 'width' && ['floral', 'lion', 'bear', 'oak', 'pine', 'staircase', 'redeemer', 'mountains', 'sail', 'railway', 'river'].includes(kit.pattern)) || (key === 'shortsWidth' && ['mountains', 'railway', 'river'].includes(kit.shortsPattern)) ? 'motifSize' : key)));
    const change = v => {
      state.change(slot, key, v); edited();
      if (['pattern', 'hem', 'shortsPattern', 'side', 'sideStyle', 'sleevesStyle', 'primary', 'sponsor', 'sponsorPatch', 'manufacturer', 'shortsEdge'].includes(key)) { const at = document.activeElement?.getAttribute('aria-label'); buildFields(); const node = document.getElementById(id); (type === 'color' ? [...node.children].find(b => b.getAttribute('aria-label') === at) : node?.trigger ?? node)?.focus({ preventScroll: true }); }
    };
    if (type === 'select' || type === 'sleeves' || type === 'manufacturer') {
      const select = element('select', { id, 'aria-labelledby': labelId });
      if (type === 'manufacturer') fill(select, [null, ...Object.keys(MANUFACTURERS)], kit.manufacturer, v => v ? MANUFACTURERS[v].name : t('noManufacturer'));
      else if (type === 'select') fill(select, { pattern: PATTERNS, shortsPattern: SHORTS_PATTERNS, sideStyle: SIDE_STYLES, sponsor: SPONSORS }[key], kit[key], value => { if (key !== 'sponsor') return t(value); if (value === 'none') return t('noSponsor'); return sponsorById(value).name; });
      else fill(select, sleeveChoices(kit.pattern), sleevesStyle(kit), t);
      row.append(select); fieldDropdowns.push(mountSelect(select)); select.addEventListener('change', () => change(type === 'manufacturer' ? select.value || null : select.value));
    }
    else if (type === 'color') { row.classList.add('kit-palette-field'); row.append(paletteControl(key, id, labelId, kit[key], change)); if (hasOpacity(key)) row.append(opacityControl(key, labelId)); }
    else if (type === 'boolean') { const input = element('input', { id, type: 'checkbox' }); input.checked = kit[key]; input.addEventListener('change', () => change(input.checked)); row.append(input); }
    else {
      row.append(sliderControl(id, labelId, RANGES[key], kit[key], change));
    }
    parent.append(row); return row;
  };
  const sections = {
    shirt(box) {
      if (!isPlain(slot)) field(box, 'pattern', 'select');
      const colour = field(box, 'primary', 'color');
      if (isPlain(slot)) colour.append(element('p', { class: 'kit-hint' }, t('keeperHint')));
      if (kit.pattern !== 'solid') field(box, 'secondary', 'color');
      if (['doubleBand', 'split2', 'split3', 'cross2', 'fanSash', 'sash2', 'chevron3', 'mosaic', 'argyle', 'collarRays'].includes(kit.pattern)) field(box, 'tertiary', 'color');
      if (['split3', 'chevron3'].includes(kit.pattern)) field(box, 'quaternary', 'color');
      if (hasCount(kit.pattern)) field(box, 'stripes', 'range');
      if (hasWidth(kit.pattern)) field(box, 'width', 'range');
      if (hasMirror(kit.pattern)) field(box, 'mirror', 'boolean');
      // The crest is always on the shirt; only a club that has no crest yet gets a note.
      if (!crestOf(club)) { const row = element('div', { class: 'kit-field' }); row.append(element('span', {}, t('crest')), element('p', { class: 'kit-hint' }, t('noCrest'))); box.append(row); }
    },
    trims(box) {
      if (hasSleevesChoice(kit.pattern)) field(box, 'sleevesStyle', 'sleeves');
      if (sleevesStyle(kit) === 'solid' && !isPlain(slot)) field(box, 'sleeves', 'color');
      // Collar, cuffs and shirt hem go together.
      field(box, 'hem', 'boolean'); if (kit.hem) field(box, 'edges', 'color');
    },
    shorts(box) {
      if (!isPlain(slot)) { field(box, 'shortsPattern', 'select'); field(box, 'shortsColor', 'color'); }
      if (kit.shortsPattern !== 'solid') field(box, 'shortsSecondary', 'color');
      if (hasShortsMirror(kit.shortsPattern)) field(box, 'shortsMirror', 'boolean');
      if (hasCount(kit.shortsPattern)) field(box, 'shortsStripes', 'range');
      if (hasWidth(kit.shortsPattern)) field(box, 'shortsWidth', 'range');
      field(box, 'side', 'boolean');
      if (kit.side) { field(box, 'sideStyle', 'select'); field(box, 'sideColor', 'color'); field(box, 'sideWidth', 'range'); }
      field(box, 'shortsEdge', 'boolean'); if (kit.shortsEdge) field(box, 'shortsEdgeColor', 'color');
    },
    sponsors(box) {
      field(box, 'manufacturer', 'manufacturer');
      field(box, 'sponsor', 'select');
      if (kit.sponsor !== 'none' || kit.manufacturer) field(box, 'sponsorColor', 'color');
      if (kit.sponsor !== 'none') { field(box, 'sponsorPatch', 'boolean'); if (kit.sponsorPatch) field(box, 'sponsorPatchColor', 'color'); }
    }
  };
  for (const [name, build] of Object.entries(sections)) {
    const section = element('div', { class: 'kit-section', 'data-section': name }), id = 'kit-section-' + name, open = name === openSection;
    const toggle = element('button', { type: 'button', class: 'kit-section-toggle', 'aria-controls': id, 'aria-expanded': String(open) }, t(name));
    const fold = element('div', { id, class: 'kit-fold' }), content = element('div', { class: 'kit-fields' });
    toggle.insertAdjacentHTML('beforeend', chevron); fold.classList.toggle('is-folded', !open);
    toggle.addEventListener('click', () => showSection(name === openSection ? '' : name));
    build(content); fold.append(element('div')); fold.firstChild.append(content); section.append(toggle, fold); box.append(section);
  }
}
// One section at a time: the open one closes in the same moment the new one opens.
function showSection(name) {
  openSection = name;
  for (const section of $('sections').children) {
    const open = section.dataset.section === name;
    section.firstChild.setAttribute('aria-expanded', String(open)); section.lastChild.classList.toggle('is-folded', !open);
    section.lastChild.classList.toggle('is-opening', open);
  }
}
function refresh() {
  const kit = state.kit(slot);
  $('loadProposal').hidden = !hasReviewKits(club); $('loadProposal').disabled = working;
  for (const b of $('slots').children) { const active = b.dataset.slot === slot; b.setAttribute('aria-pressed', String(active)); b.classList.toggle('is-active', active); }
  $('third-tools').hidden = slot !== 'third'; $('create').hidden = !!kit; $('remove').hidden = !kit; $('reset').disabled = !kit || working;
  $('create').disabled = $('remove').disabled = working;
  $('undo').disabled = working || !state.canUndo(); $('redo').disabled = working || !state.canRedo();
  // A goalkeeper who looks like a player blocks saving, so it shows whichever kit is open.
  const clashes = state.keeperClashes(), alike = state.similar(slot), notice = (key, slots) => slots.length ? [t(key) + ' ' + slots.map(t).join(', ')] : [];
  $('warning').textContent = [...notice('keeperClash', clashes), ...notice('similar', alike), ...(state.sponsorMismatch() ? [t('sponsorMismatch')] : [])].join(' · ');
  document.getElementById('kit-field-primary')?.check?.();
  $('save').disabled = working || !savable(); $('save').textContent = t(working ? 'saving' : 'save');
  $('sections').inert = working;
  $('status').textContent = !storable ? t('schemaUnavailable') : note ? t(note) : state.dirty() ? t('unsaved') : version ? '' : t('defaults');
  draw();
}
function edited() { note = ''; refresh(); }
function pickerOptions() {
  const byName = clubs.filter(c => c.countryId === club.countryId).sort((a, b) => a.primaryName.localeCompare(b.primaryName));
  fill($('country'), [...new Set(clubs.map(c => c.countryId))], club.countryId, t);
  fill($('club'), byName.map(c => c.clubKey), club.clubKey, key => byName.find(c => c.clubKey === key).primaryName);
  fill($('player'), players.map(p => p.id), player, id => players.find(p => p.id === id).name || t('player') + ' ' + id);
  fill($('competition'), patchChoices(club, competitions), patch, id => competitions.find(c => c.id === id)?.name ?? t('noPatch'));
  for (const name of ['country', 'club', 'player', 'competition']) { if (working) $(name).disabled = true; pickers[name](); }
}
// The shared app shell falls back to Dashboard for unregistered DEV-only paths.
// Keep the Kit Editor's own title authoritative without touching public routes.
const updatePageTitle = pageTitle(host, root, '/dev/kit-editor', t);
function translatePage() {
  updatePageTitle();
  for (const node of root.querySelectorAll('[data-kit-copy]')) node.textContent = t(node.dataset.kitCopy);
  for (const node of root.querySelectorAll('[data-kit-aria]')) node.setAttribute('aria-label', t(node.dataset.kitAria));
  for (const b of $('slots').children) b.textContent = t(b.dataset.slot);
  $('gate').textContent = gateKey ? t(gateKey) : '';
  if (switching) show('loading');
  else if (state) { pickerOptions(); buildFields(); refresh(); }
}

function gate(key) {
  gateKey = key; $('gate').textContent = key ? t(key) : ''; $('gate').hidden = !key; $('content').hidden = !!key;
  $('retry').hidden = key !== 'unavailable'; root.setAttribute('aria-busy', String(key === 'checking'));
}
const refused = error => gate(refusal(error));
// Keep the existing layout and controls mounted during a club-data request.
function lockClubSwitch(active) {
  switching = active;
  for (const name of ['slots', 'sections', 'third-tools']) $(name).inert = active;
  if (!active) return;
  for (const name of ['country', 'club', 'player', 'competition']) { $(name).disabled = true; pickers[name](); }
  for (const name of ['undo', 'redo', 'save', 'reset', 'create', 'remove', 'download']) $(name).disabled = true;
  ++ticket; // A late portrait result from the prior club must not clear the loading message.
  show('loading');
}
/** Opens one club; an answer that arrives after another choice is ignored. */
async function openClub(next, keepNote = false) {
  const requestTicket = ++opening, inPlace = !!state && !gateKey && !$('content').hidden;
  if (inPlace) lockClubSwitch(true); else gate('checking');
  try {
    const result = await request('/api/dev/club-kits?club=' + next.clubKey);
    if (requestTicket !== opening) return false;
    const eligible = await compatiblePlayers(result, requestTicket);
    if (!eligible || requestTicket !== opening) return false;
    club = next; state = createState(club, result.kits); version = result.version; storable = result.savable; players = eligible.players; signed = eligible.signed; patch = club.league;
    history.replaceState(history.state, '', '/dev/kit-editor/' + club.countryId.toLowerCase() + '/' + club.clubId + location.search + location.hash);
    if (!players.some(p => p.id === player)) player = players[0]?.id ?? null;
    if (!keepNote) note = '';
    lockClubSwitch(false); announce(true); gate(null); pickerOptions(); buildFields(); refresh(); return true;
  } catch (error) {
    if (requestTicket !== opening) return false;
    lockClubSwitch(false);
    if (!inPlace || [401, 403].includes(error.status)) refused(error);
    else { note = 'unavailable'; pickerOptions(); refresh(); }
    return false;
  }
}
async function start() {
  const ticket = ++opening; lockClubSwitch(false); gate('checking');
  try {
    const result = await request('/api/dev/club-kits');
    if (ticket !== opening) return;
    clubs = result.clubs.map(c => ({ ...c, countryId: c.clubKey.split('-')[0], clubId: Number(c.clubKey.split('-')[1]), primaryName: c.name }));
    const route = location.pathname.match(/^\/dev\/kit-editor\/(br|de|eng|es|fr|it|nl|pt)\/([1-9]|[1-3][0-9]|40)$/);
    const linked = route && route[1].toUpperCase() + '-' + route[2];
    await openClub(clubs.find(c => c.clubKey === club?.clubKey) ?? clubs.find(c => c.clubKey === linked) ?? clubs.find(c => c.countryId === 'IT' && crestOf(c)) ?? clubs[0]);
  } catch (error) { if (ticket === opening) refused(error); }
}
const mayLeave = () => !state?.dirty() || confirm(t('leave'));
async function choose(next, name) {
  if (switching) return;
  if (working || !mayLeave()) { pickerOptions(); return; }
  if (await openClub(next)) $(name).trigger.focus({ preventScroll: true });
}
// Starting kits can also be saved exactly as they are.
// Shows the kit that changed, so the effect is always in view.
function travel(step) {
  if (!state || working || switching || gateKey) return;
  const changed = state[step](); if (!changed) return;
  slot = changed; buildFields(); edited();
}
const savable = () => storable && !state.sponsorMismatch() && !state.keeperClashes().length && (state.dirty() || !version);
async function save() {
  if (working || switching || !savable()) return;
  working = true; note = ''; pickerOptions(); refresh();
  try {
    const { csrfToken } = await request('/api/admin/session');
    const result = await request('/api/dev/club-kits', csrfToken, { clubKey: club.clubKey, expectedVersion: version, kits: state.kits() });
    version = result.version; state.markSaved(result.kits); note = 'saved';
  } catch (error) {
    if (error.code === 'stale_club_kits') { working = false; note = 'conflict'; await openClub(club, true); return; }
    // The edited kit stays on screen, so nothing is lost and Save can be pressed again.
    note = error.status === 403 ? 'saveDenied' : 'saveFailed';
  } finally { working = false; }
  if (state) { pickerOptions(); refresh(); }
}

for (const b of $('slots').children) b.addEventListener('click', () => { slot = b.dataset.slot; buildFields(); refresh(); });
$('country').addEventListener('change', () => choose(clubs.filter(c => c.countryId === $('country').value).sort((a, b) => a.primaryName.localeCompare(b.primaryName))[0], 'country'));
$('club').addEventListener('change', () => choose(clubs.find(c => c.clubKey === $('club').value), 'club'));
$('player').addEventListener('change', () => {
  const next = Number($('player').value);
  if (switching || next === player || !players.some(p => p.id === next)) return;
  player = next; ++ticket; show('loading'); refresh();
});
$('competition').addEventListener('change', () => { patch = $('competition').value || null; refresh(); });
$('create').addEventListener('click', () => { state.createThird(); buildFields(); edited(); });
$('remove').addEventListener('click', () => { state.removeThird(); buildFields(); edited(); });
$('loadProposal').addEventListener('click', () => { if (state.dirty() && !confirm(t('leave'))) return; state.loadProposal(); slot = 'home'; buildFields(); edited(); });
$('reset').addEventListener('click', () => { state.reset(slot); buildFields(); edited(); });
for (const step of ['undo', 'redo']) $(step).addEventListener('click', () => travel(step));
// The usual shortcuts; inside a number box they keep correcting what is being typed.
addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.matches?.('input[type=number],input[type=text],input[type=search],textarea')) return;
  const key = event.key.toLowerCase(), step = key === 'z' ? event.shiftKey ? 'redo' : 'undo' : key === 'y' && !event.shiftKey ? 'redo' : '';
  if (step) { event.preventDefault(); travel(step); }
});
$('save').addEventListener('click', save);
$('retry').addEventListener('click', start);
$('download').addEventListener('click', () => $('portrait').toBlob(blob => { const link = element('a', { href: URL.createObjectURL(blob), download: club.clubKey + '-' + slot + '-' + player + '.png' }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); }));
addEventListener('beforeunload', event => { if (state?.dirty()) event.preventDefault(); });
// A page restored by the Back button checks the permission again before showing anything.
addEventListener('pagehide', () => { opening++; });
addEventListener('pageshow', event => { if (event.persisted) start(); });
followLanguage(translatePage, updatePageTitle);
host.hidden = false; translatePage(); start();
