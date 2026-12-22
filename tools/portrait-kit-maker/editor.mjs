import { PATTERNS, SLEEVES, createState, hasCount, hasSleevesChoice, hasWidth, languageNames, languages, neutrals, palette, patchChoices, sleevesStyle, toRender, translate } from './model.mjs';
/* global portraitKitEngine */
const $ = id => document.getElementById(id);
const { clubs, crests, competitions, photos } = JSON.parse($('kit-data').textContent);
// Club numbers restart in every country.
const crestId = c => c.countryId + '-' + c.clubId;
const countries = [...new Set(clubs.map(c => c.countryId))];
let lang = 'it', slot = 'home', openSection = 'shirt', player = photos[0].id, club = clubs.find(c => c.countryId === 'IT' && crests[crestId(c)]) || clubs[0];
let state = createState(club), patch = club.league;
const t = key => translate(lang, key);
const element = (tag, attrs = {}, text = '') => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.textContent = text; return el; };

// The photo work runs beside the page, so the controls never freeze. Without workers it runs in the page.
function engineLoop(engine, send) {
  const known = {};
  return ({ type, id, kit, photo, ticket }) => {
    try {
      if (type === 'load') { known[id] = engine.segment(photo); send({ type, id, ok: known[id].ok }); return; }
      const pixels = engine.renderKit(known[id], kit);
      send({ type, id, ticket, pixels, width: known[id].w, height: known[id].h });
    } catch { send({ type, id, ticket, ok: false }); }
  };
}
// One worker for each player: reading the next photos never delays the one on screen.
const status = {}, workers = {};
let source, inPageRun;
function post(message) {
  if (!inPageRun) {
    try { (workers[message.id] ??= startWorker()).postMessage(message); return; } catch { inPageRun = engineLoop(portraitKitEngine(), receive); }
  }
  setTimeout(() => inPageRun(message));
}
function startWorker() {
  source ??= URL.createObjectURL(new Blob(['onmessage=(run=>e=>run(e.data))((' + engineLoop + ')((' + portraitKitEngine + ')(),m=>postMessage(m,m.pixels?[m.pixels.buffer]:[])))'], { type: 'text/javascript' }));
  const worker = new Worker(source);
  worker.onmessage = e => receive(e.data);
  worker.onerror = e => { e.preventDefault(); if (!inPageRun) usePage(); };
  return worker;
}
function usePage() {
  inPageRun = engineLoop(portraitKitEngine(), receive);
  for (const id of Object.keys(status)) delete status[id];
  busy = false; draw();
}

let busy = false, again = false, ticket = 0, artCache = {};
async function pixelsOf(src, width, height) {
  const img = new Image(); img.src = src; await img.decode();
  const canvas = element('canvas'); canvas.width = width || img.naturalWidth; canvas.height = height || img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
async function load(id) {
  if (status[id]) return;
  status[id] = 'loading';
  try { const { data, width, height } = await pixelsOf(photos.find(p => p.id === id).src); post({ type: 'load', id, photo: { data, width, height } }); }
  catch { receive({ type: 'load', id, ok: false }); }
}
function receive(message) {
  if (message.type === 'load') {
    status[message.id] = message.ok ? 'ready' : 'failed';
    if (message.id === player) draw();
    const next = !inPageRun && photos.find(p => !status[p.id]); if (next) load(next.id);
    return;
  }
  busy = false;
  if (message.pixels && message.id === player && state.kit(slot)) {
    const canvas = $('portrait');
    if (canvas.width !== message.width) { canvas.width = message.width; canvas.height = message.height; }
    canvas.getContext('2d').putImageData(new ImageData(message.pixels, message.width, message.height), 0, 0);
    canvas.dataset.ticket = message.ticket;
    show(null);
  }
  if (again) { again = false; draw(); }
}
function show(key) { $('message').textContent = key ? t(key) : ''; $('portrait').classList.toggle('is-waiting', !!key); $('download').disabled = !!key; }
// One picture at a time: while one is being made only the latest change is kept.
async function draw() {
  const kit = state.kit(slot);
  if (!kit) return show('absent');
  if (status[player] === 'failed') return show('failed');
  if (status[player] !== 'ready') { show('loading'); load(player); return; }
  if (busy) { again = true; return; }
  busy = true;
  const wanted = toRender(kit), art = { crest: crests[crestId(club)], patch: competitions.find(c => c.id === patch)?.src };
  for (const [name, src] of Object.entries(art)) {
    if (!src) continue;
    try { const { data, width, height } = artCache[src] ??= await pixelsOf(src); wanted[name] = { data, width, height }; } catch { /* The shirt is still shown without it. */ }
  }
  post({ type: 'draw', id: player, kit: wanted, ticket: ++ticket });
}

// Same trigger, menu, option and chevron classes as the site combobox.
let opened = null;
function closeDropdown(restore = false) { if (opened) opened.close(restore); }
document.addEventListener('pointerdown', event => { if (opened && !opened.root.contains(event.target)) closeDropdown(); });
document.addEventListener('focusin', event => { if (opened && !opened.root.contains(event.target)) closeDropdown(); });
function dropdown(id, labelId, values, selected, display, onChange) {
  const root = element('div', { class: 'language-control kit-dropdown' });
  const trigger = element('button', { id, type: 'button', class: 'language-trigger', role: 'combobox', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': id + '-menu', 'aria-labelledby': labelId + ' ' + id + '-value' });
  const text = element('span', { id: id + '-value', class: 'kit-dropdown-value' }, display(selected));
  trigger.innerHTML = '<svg class="language-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  trigger.prepend(text);
  const menu = element('div', { id: id + '-menu', class: 'language-menu', role: 'listbox', 'aria-labelledby': labelId }); menu.hidden = true;
  let index = values.indexOf(selected), active = index, typed = '', typedAt = 0;
  const options = values.map((v, i) => { const node = element('div', { id: id + '-option-' + i, class: 'language-option', role: 'option', 'aria-selected': String(i === index) }, display(v)); node.addEventListener('pointerdown', e => e.preventDefault()); node.addEventListener('click', () => choose(i)); menu.append(node); return node; });
  const api = { root, close }; root.append(trigger, menu);
  function highlight(i) { active = i; options.forEach((node, j) => node.toggleAttribute('data-active', j === i)); options[i].setAttribute('data-active', 'true'); trigger.setAttribute('aria-activedescendant', options[i].id); options[i].scrollIntoView({ block: 'nearest' }); }
  function close(restore = false) { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-activedescendant'); if (opened === api) opened = null; if (restore && trigger.isConnected) trigger.focus({ preventScroll: true }); }
  function open(i = index) { closeDropdown(); opened = api; menu.hidden = false; trigger.setAttribute('aria-expanded', 'true'); const bounds = trigger.getBoundingClientRect(), below = window.innerHeight - bounds.bottom, above = bounds.top; const up = below < Math.min(menu.scrollHeight + 12, 280) && above > below; root.classList.toggle('opens-up', up); menu.style.maxHeight = Math.max(56, Math.min(280, (up ? above : below) - 12)) + 'px'; highlight(i); }
  function choose(i) { const changed = index !== i; index = i; text.textContent = display(values[i]); options.forEach((node, j) => node.setAttribute('aria-selected', String(j === i))); close(true); if (changed) onChange(values[i]); }
  trigger.addEventListener('click', () => menu.hidden ? open() : close(true));
  trigger.addEventListener('keydown', e => {
    const key = e.key;
    if (key === 'Tab') return close();
    if (key === 'Escape' && !menu.hidden) { e.preventDefault(); e.stopPropagation(); return close(true); }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      e.preventDefault(); const next = key === 'Home' ? 0 : key === 'End' ? values.length - 1 : (active + (key === 'ArrowDown' ? 1 : -1) + values.length) % values.length;
      if (menu.hidden) open(key === 'Home' || key === 'End' ? next : index); else highlight(next);
      return;
    }
    if (key === 'Enter' || key === ' ') { e.preventDefault(); if (menu.hidden) open(); else choose(active); return; }
    if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typed = e.timeStamp - typedAt < 700 ? typed + key.toLocaleLowerCase() : key.toLocaleLowerCase(); typedAt = e.timeStamp;
      const from = (menu.hidden ? index : active) + (typed.length === 1 ? 1 : 0), found = values.map((_, j) => (from + j) % values.length).find(i => display(values[i]).toLocaleLowerCase().startsWith(typed));
      if (found !== undefined) { e.preventDefault(); if (menu.hidden) open(found); else highlight(found); }
    }
  });
  return root;
}
function colorLabel(value) {
  const roles = [];
  if (value === club.primaryColor.toUpperCase()) roles.push(t('clubPrimary'));
  if (value === club.secondaryColor.toUpperCase()) roles.push(t('clubSecondary'));
  if (neutrals[value]) roles.push(t(neutrals[value]));
  return roles.join(' / ') + ' — ' + value;
}
function paletteControl(id, labelId, value, change) {
  const root = element('div', { id, class: 'kit-palette', role: 'group', 'aria-labelledby': labelId }), values = palette(club);
  const buttons = values.map(v => {
    const btn = element('button', { type: 'button', class: 'kit-color-choice', 'aria-label': colorLabel(v), title: colorLabel(v), 'aria-pressed': String(v === value) });
    const sample = element('span', { class: 'kit-color-sample', 'aria-hidden': 'true' }); sample.style.backgroundColor = v;
    btn.append(sample, element('span', { class: 'kit-color-tick', 'aria-hidden': 'true' }, '✓'));
    btn.addEventListener('click', () => { buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(values[i] === v))); change(v); });
    return btn;
  });
  root.append(...buttons); return root;
}
function buildFields() {
  closeDropdown();
  const root = $('sections'), kit = state.kit(slot); root.replaceChildren();
  if (!kit) return;
  const field = (parent, key, type, range) => {
    const id = 'field-' + key, labelId = id + '-label', row = element('div', { class: 'field' }), native = type === 'range' || type === 'boolean';
    row.append(element(native ? 'label' : 'span', native ? { id: labelId, for: id } : { id: labelId }, t(key)));
    const change = v => {
      state.change(slot, key, v); refresh();
      if (['pattern', 'side', 'sleevesStyle', 'primary'].includes(key)) { const at = document.activeElement?.getAttribute('aria-label'); buildFields(); const node = $(id); (type === 'color' ? [...node.children].find(b => b.getAttribute('aria-label') === at) : node)?.focus({ preventScroll: true }); }
    };
    if (type === 'select') row.append(dropdown(id, labelId, PATTERNS, kit[key], t, change));
    else if (type === 'sleeves') row.append(dropdown(id, labelId, SLEEVES, sleevesStyle(kit), t, change));
    else if (type === 'color') { row.classList.add('palette-field'); row.append(paletteControl(id, labelId, kit[key], change)); }
    else if (type === 'boolean') { const input = element('input', { id, type: 'checkbox' }); input.checked = kit[key]; input.addEventListener('change', () => change(input.checked)); row.append(input); }
    else {
      const [min, max, step] = range, wrap = element('div', { class: 'range-row' }), input = element('input', { id, type: 'range', min, max, step, value: kit[key] }), output = element('output', { for: id }, String(kit[key]));
      input.addEventListener('input', () => { output.textContent = input.value; change(Number(input.value)); }); wrap.append(input, output); row.append(wrap);
    }
    parent.append(row); return row;
  };
  const sections = {
    shirt(box) {
      field(box, 'pattern', 'select'); field(box, 'primary', 'color');
      if (kit.pattern !== 'solid') field(box, 'secondary', 'color');
      if (hasCount(kit.pattern)) field(box, 'stripes', 'range', [3, 11, 2]);
      if (hasWidth(kit.pattern)) field(box, 'width', 'range', [15, 85, 5]);
      // The crest is always on the shirt; only a club that has no crest yet gets a note.
      if (!crests[crestId(club)]) { const row = element('div', { class: 'field' }); row.append(element('span', {}, t('crest')), element('p', { class: 'hint' }, t('noCrest'))); box.append(row); }
    },
    trims(box) {
      if (hasSleevesChoice(kit.pattern)) field(box, 'sleevesStyle', 'sleeves');
      if (sleevesStyle(kit) === 'solid') field(box, 'sleeves', 'color');
      // Cuffs, collar and the optional bottom hem always share one colour.
      field(box, 'edges', 'color'); field(box, 'hem', 'boolean');
    },
    shorts(box) { field(box, 'shortsColor', 'color'); field(box, 'side', 'boolean'); if (kit.side) field(box, 'sideColor', 'color'); }
  };
  for (const [name, fill] of Object.entries(sections)) {
    const details = element('details', { 'data-section': name }), box = element('div', { class: 'fields' });
    details.open = name === openSection; details.append(element('summary', {}, t(name)), box); fill(box);
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return;
      if (details.open) { openSection = name; for (const other of root.querySelectorAll('details')) if (other !== details) other.open = false; }
      else { closeDropdown(); if (openSection === name) openSection = ''; }
    });
    root.append(details);
  }
}
function refresh() {
  const kit = state.kit(slot);
  for (const b of $('slots').children) { const active = b.dataset.slot === slot; b.setAttribute('aria-pressed', String(active)); b.classList.toggle('is-active', active); }
  for (const b of $('players').children) b.setAttribute('aria-pressed', String(b.dataset.id === String(player)));
  $('third-tools').hidden = slot !== 'third'; $('create').hidden = !!kit; $('remove').hidden = !kit; $('reset').disabled = !kit;
  $('warning').textContent = state.similar(slot) ? t('similar') : '';
  $('portrait').setAttribute('aria-label', t('player') + ' ' + player + ' — ' + club.primaryName + ' — ' + t(slot));
  draw();
}
function selectClub(next) { club = next; state = createState(club); patch = club.league; buildClubs(); buildFields(); refresh(); }
function buildClubs() {
  closeDropdown();
  const byName = id => clubs.filter(c => c.countryId === id).sort((a, b) => a.primaryName.localeCompare(b.primaryName));
  $('country-host').replaceChildren(dropdown('country', 'country-label', countries, club.countryId, t, v => { selectClub(byName(v)[0]); $('country').focus({ preventScroll: true }); }));
  $('club-host').replaceChildren(dropdown('club', 'club-label', byName(club.countryId), club, c => c.primaryName, v => { selectClub(v); $('club').focus({ preventScroll: true }); }));
  $('competition-host').replaceChildren(dropdown('competition', 'competition-label', patchChoices(club, competitions), patch, id => competitions.find(c => c.id === id)?.name ?? t('noPatch'), v => { patch = v; refresh(); }));
}
function translatePage() {
  document.documentElement.lang = lang; document.querySelector('h1').textContent = t('title'); document.title = 'Football Conductor — ' + t('title');
  for (const id of ['notice', 'theme', 'create', 'remove', 'reset', 'download']) $(id).textContent = t(id);
  for (const id of ['language', 'country', 'club', 'competition']) $(id + '-label').textContent = t(id);
  $('slots').setAttribute('aria-label', t('kits')); $('players').setAttribute('aria-label', t('player'));
  document.querySelector('.preview').setAttribute('aria-label', t('preview')); document.querySelector('.controls').setAttribute('aria-label', t('controls'));
  for (const b of $('slots').children) b.textContent = t(b.dataset.slot);
  for (const b of $('players').children) b.setAttribute('aria-label', t('player') + ' ' + b.dataset.id);
  $('language-host').replaceChildren(dropdown('language', 'language-label', languages, lang, v => languageNames[v], v => { lang = v; translatePage(); $('language').focus({ preventScroll: true }); }));
  buildClubs(); buildFields(); refresh();
}
for (const photo of photos) {
  const button = element('button', { type: 'button', class: 'player-choice', 'data-id': photo.id }), img = element('img', { src: photo.src, alt: '' });
  button.append(img); button.addEventListener('click', () => { player = photo.id; refresh(); }); $('players').append(button);
}
for (const b of $('slots').children) b.addEventListener('click', () => { slot = b.dataset.slot; buildFields(); refresh(); });
$('create').addEventListener('click', () => { state.createThird(); buildFields(); refresh(); });
$('remove').addEventListener('click', () => { state.removeThird(); buildFields(); refresh(); });
$('reset').addEventListener('click', () => { state.reset(slot); buildFields(); refresh(); });
$('theme').addEventListener('click', () => { const light = document.documentElement.dataset.theme !== 'light'; document.documentElement.dataset.theme = light ? 'light' : 'dark'; $('theme').setAttribute('aria-pressed', String(light)); });
$('download').addEventListener('click', () => $('portrait').toBlob(blob => { const link = element('a', { href: URL.createObjectURL(blob), download: crestId(club) + '-' + slot + '-' + player + '.png' }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); }));
translatePage();
